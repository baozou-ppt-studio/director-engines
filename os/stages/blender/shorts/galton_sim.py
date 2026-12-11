"""2-D Galton board simulation in numpy (discs vs pegs, walls, bin dividers and each other).

Bullet in Blender was tried first: with any restitution/friction mix the marbles either
perched on pegs or kept their sideways momentum and rolled diagonally to the walls
(spread 4x the binomial value). A small custom solver with energy loss on every peg hit
diffuses properly and is fully deterministic, so the scene is simulated here and Blender
only renders the baked positions.
"""
import math

import numpy as np

R = 0.3
PEG_R = 0.36
PEG_DX = 1.6
PEG_DY = PEG_DX * 0.866
ROWS, BINS = 14, 19
HALF_W = BINS * PEG_DX / 2
Y_PEG_TOP = 0.0
Y_BIN_TOP = -(ROWS - 1) * PEG_DY - 1.0
Y_FLOOR = Y_BIN_TOP - 12.0
Y_TOP = 18.0
Y_RELEASE = Y_PEG_TOP + 2.0
DIV_HALF = 0.06
G = 30.0


def pegs():
    out = []
    for r in range(ROWS):
        off = 0.0 if r % 2 == 0 else PEG_DX / 2
        x = -HALF_W + off
        while x <= HALF_W + 1e-6:
            if -HALF_W + 0.25 < x < HALF_W - 0.25:
                out.append((x, Y_PEG_TOP - r * PEG_DY))
            x += PEG_DX
    return np.array(out)


def dividers():
    return np.array([-HALF_W + i * PEG_DX for i in range(BINS + 1)])


def simulate(n_balls=240, dur=24.0, fps=30, sub=20, release=(1.0, 16.5), seed=7, e_peg=0.32, e_ball=0.2, e_wall=0.3, mu=0.25):
    rng = np.random.default_rng(seed)
    P = pegs()
    D = dividers()
    dt = 1.0 / (fps * sub)
    n_frames = int(dur * fps)
    t_rel = release[0] + np.arange(n_balls) * (release[1] - release[0]) / n_balls
    pos = np.zeros((n_balls, 2))
    pos[:, 0] = 300.0 + np.arange(n_balls)  # parked
    vel = np.zeros((n_balls, 2))
    active = np.zeros(n_balls, bool)
    frames = np.zeros((n_frames, n_balls, 2), np.float32)
    g = np.array([0.0, -G])

    def resolve(i_idx, n, depth, e, other_v=None):
        # push out along n and kill the normal velocity (restitution e), damp tangential by mu
        pos[i_idx] += n * depth[:, None]
        vn = np.sum(vel[i_idx] * n, axis=1)
        approaching = vn < 0
        impact = vn < -0.8  # resting contacts slide freely; only real hits lose tangential speed
        vt = vel[i_idx] - vn[:, None] * n
        new_vn = np.where(approaching, -e * vn, vn)
        vel[i_idx] = vt * np.where(impact, 1 - mu, 1.0)[:, None] + new_vn[:, None] * n

    for f in range(n_frames):
        for s in range(sub):
            t = (f * sub + s) * dt
            newly = (~active) & (t_rel <= t)
            if newly.any():
                idx = np.nonzero(newly)[0]
                pos[idx] = np.stack([rng.uniform(-0.08, 0.08, len(idx)), np.full(len(idx), Y_RELEASE)], 1)
                vel[idx] = np.stack([np.zeros(len(idx)), np.full(len(idx), -1.0)], 1)
                active[idx] = True
            a = np.nonzero(active)[0]
            if not len(a):
                continue
            vel[a] += g * dt
            vel[a] *= 0.9995
            pos[a] += vel[a] * dt
            # pegs (only balls in the peg band)
            band = a[(pos[a, 1] < Y_PEG_TOP + 1) & (pos[a, 1] > Y_PEG_TOP - ROWS * PEG_DY)]
            if len(band):
                d = pos[band, None, :] - P[None, :, :]
                dist = np.linalg.norm(d, axis=2)
                bi, pi = np.nonzero(dist < R + PEG_R)
                if len(bi):
                    n = d[bi, pi] / np.maximum(dist[bi, pi], 1e-6)[:, None]
                    # a tiny random tilt of the contact normal stands in for surface imperfection
                    ang = rng.normal(0, 0.06, len(bi))
                    c, s_ = np.cos(ang), np.sin(ang)
                    n = np.stack([n[:, 0] * c - n[:, 1] * s_, n[:, 0] * s_ + n[:, 1] * c], 1)
                    resolve(band[bi], n, (R + PEG_R) - dist[bi, pi], e_peg)
            # side walls and floor
            for sign in (-1, 1):
                hit = a[sign * pos[a, 0] > HALF_W - R]
                if len(hit):
                    resolve(hit, np.tile([-sign, 0.0], (len(hit), 1)), sign * pos[hit, 0] - (HALF_W - R), e_wall)
            hit = a[pos[a, 1] < Y_FLOOR + R]
            if len(hit):
                resolve(hit, np.tile([0.0, 1.0], (len(hit), 1)), (Y_FLOOR + R) - pos[hit, 1], 0.1)
            # bin dividers: vertical segments from floor to Y_BIN_TOP (capsules)
            low = a[pos[a, 1] < Y_BIN_TOP + R + DIV_HALF]
            if len(low):
                cz = np.clip(pos[low, 1], Y_FLOOR, Y_BIN_TOP)
                d = np.stack([pos[low, None, 0] - D[None, :], np.repeat((pos[low, 1] - cz)[:, None], len(D), 1)], 2)
                dist = np.linalg.norm(d, axis=2)
                bi, di = np.nonzero(dist < R + DIV_HALF)
                if len(bi):
                    n = d[bi, di] / np.maximum(dist[bi, di], 1e-6)[:, None]
                    resolve(low[bi], n, (R + DIV_HALF) - dist[bi, di], e_wall)
            # ball-ball
            if len(a) > 1:
                d = pos[a, None, :] - pos[None, a, :]
                dist = np.linalg.norm(d, axis=2)
                iu = np.triu_indices(len(a), 1)
                close = dist[iu] < 2 * R
                if close.any():
                    i1, i2 = a[iu[0][close]], a[iu[1][close]]
                    dd = dist[iu][close]
                    n = (pos[i1] - pos[i2]) / np.maximum(dd, 1e-6)[:, None]
                    corr = (2 * R - dd)[:, None] * n * 0.5
                    np.add.at(pos, i1, corr)
                    np.add.at(pos, i2, -corr)
                    rv = np.sum((vel[i1] - vel[i2]) * n, axis=1)
                    imp = np.where(rv < 0, -(1 + e_ball) * rv / 2, 0.0)[:, None] * n
                    np.add.at(vel, i1, imp)
                    np.add.at(vel, i2, -imp)
        frames[f] = pos
    return frames, t_rel


if __name__ == "__main__":
    import sys
    import time
    t0 = time.time()
    fr, _ = simulate(int(sys.argv[1]) if len(sys.argv) > 1 else 240)
    end = fr[-1]
    inbin = end[:, 1] < Y_BIN_TOP
    k = np.clip(((end[inbin, 0] + HALF_W) / PEG_DX).astype(int), 0, BINS - 1)
    counts = np.bincount(k, minlength=BINS)
    sd = math.sqrt(np.sum(counts * (np.arange(BINS) - (BINS - 1) / 2) ** 2) / max(1, counts.sum()))
    print("bins", counts.tolist(), "not in bins", int((~inbin).sum()), f"sd {sd:.2f} (binomial {math.sqrt(ROWS) / 2:.2f})", f"{time.time() - t0:.0f}s")
