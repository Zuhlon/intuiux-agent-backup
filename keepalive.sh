#!/bin/bash
cd /home/z/my-project

# Start Next.js
node node_modules/.bin/next dev &
SERVER_PID=$!

# Give server time to start
sleep 5

# Ping server every 2 seconds to keep it alive
while true; do
  curl -s -o /dev/null http://localhost:3000 > /dev/null 2>&1
  sleep 2
  
  # Check if server process exists
  if ! ps -p $SERVER_PID > /dev/null 2>&1; then
    echo "$(date): Restarting server..." >> /home/z/my-project/server-monitor.log
    node node_modules/.bin/next dev &
    SERVER_PID=$!
    sleep 5
  fi
done
