nvidia-smi; df -h /work | tail -1; free -g | head -2
head -c 300000 /dev/urandom > /tmp/probe.bin; md5sum /tmp/probe.bin; emit /tmp/probe.bin probe.bin
