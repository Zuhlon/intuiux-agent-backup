#!/bin/bash
cd /home/z/my-project

# Start Next.js in background
node node_modules/.bin/next dev &
SERVER_PID=$!

# Keep script alive and monitor server
while true; do
  sleep 5
  if ! ps -p $SERVER_PID > /dev/null 2>&1; then
    echo "$(date): Server died, restarting..." >> /home/z/my-project/server-monitor.log
    node node_modules/.bin/next dev &
    SERVER_PID=$!
  fi
done
