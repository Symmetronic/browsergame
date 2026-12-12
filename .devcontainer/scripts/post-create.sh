#!/bin/sh
set -e

sudo /usr/local/bin/init-firewall.sh
npm ci
npm run prepare
