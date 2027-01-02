# Arch T2 reference installation

The reference laptop is a MacBookPro15,1, booting Arch from an encrypted
Btrfs root. This is a hardware-specific reference, not a disk installer.

- Kernel: linux-t2, with linux-t2-headers.
- EFI on /boot (FAT32, umask=0077). Systemd-boot, a per-installation loader
  entry and an EFI fallback loader.
- LUKS2 mapper cryptroot, Btrfs subvolumes @, @home, @snapshots, @log, @pkg.
- Root options: noatime, compress=zstd:3. No disk swap: zram only.
- Initramfs MODULES: t2bce_dma t2bce_core t2bce_vhci.
- HOOKS: base systemd autodetect microcode modconf kms keyboard sd-vconsole
  block sd-encrypt filesystems fsck.
- Kernel options: intel_iommu=on iommu=pt pm_async=off; the encrypted-root
  UUID and root flags must be constructed for the actual installation.
- Firmware extracted from the original macOS installation is private.
  Keep a separate backup; never add the archive to Git.

Additional system packages on the reference installation: btrfs-progs,
cryptsetup, linux-firmware, iwd, zram-generator, snapper, snap-pac, usbutils,
alsa-utils and powertop.

## Services

The working machine enables iwd, systemd-resolved, systemd-timesyncd,
sshd, bluetooth, power-profiles-daemon, t2fanrd, tiny-dfr, greetd,
systemd-boot-update, snapper-cleanup.timer, and snapper-timeline.timer.
User services are DMS, WirePlumber and the PipeWire and PipeWire-Pulse
sockets. DMS is associated with the Niri session.

The greeter configuration is created by the DMS greeter installer:
run dms-greeter install interactively and select Niri. Avoid overwriting
its generated files and ACLs with a static configuration.

The small system configuration examples in system/ should be compared
with the target machine before installation. They are intentionally not
applied by Chezmoi. In particular, keep the tiny-dfr writable exception
limited to the Touch Bar brightness attribute.

## Verification

Run niri validate before restarting the desktop. Check systemctl --failed,
systemctl --user --failed, wpctl status, Bluetooth, brightness, and suspend
on the actual hardware. Keep a working USB installer and snapshots.
The EFI partition and home subvolume are not covered by root snapshots.
