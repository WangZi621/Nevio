#!/bin/bash
# Runs inside a Fedora container (see .github/workflows/desktop.yml), from desktop/, with dist/Nevio-fedora.rpm built.
# Installs the package the way a person would, checks it asked Fedora for everything it needs, then runs the app.
set -euo pipefail
cat /etc/fedora-release

dnf install -y ./dist/Nevio-fedora.rpm
if ldd /opt/Nevio/nevio | grep "not found"; then echo "the package doesn't ask for these libraries"; exit 1; fi
test -f /usr/share/applications/nevio.desktop # the icon in the apps list

# only for the test: a pretend screen, a font, and Node to drive the app. Not run as root, so the sandbox is really on.
dnf install -y nodejs xorg-x11-server-Xvfb xorg-x11-xauth dejavu-sans-fonts
useradd --create-home --uid "$(stat -c %u .)" tester
as_tester() { runuser -u tester -- xvfb-run -a "$@"; }
as_tester node --test test/smoke.test.js
as_tester node test/installed.js /opt/Nevio/nevio

dnf remove -y nevio
test ! -e /opt/Nevio/nevio # removing it leaves nothing behind
