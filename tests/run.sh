#!/bin/bash
# Runs the browser tests in headless Chrome. Usage: tests/run.sh <chrome> <tests URL>
# The test page puts its result in its title, which Chrome's debugging port reports.
profile=$(mktemp -d)
port=9377
"$1" --headless=new --no-first-run --user-data-dir="$profile" --remote-debugging-port=$port "$2" > /dev/null 2>&1 &
chrome=$!
trap 'kill $chrome; wait $chrome 2> /dev/null; rm -rf "$profile"' EXIT

for _ in $(seq 90); do
  sleep 1
  result=$(curl -s "http://127.0.0.1:$port/json/list" | grep -o 'RESULT: [^"]*')
  if [ -n "$result" ]; then
    echo "$result"
    [[ $result == "RESULT: ALL "* ]]
    exit
  fi
done
echo "The tests didn't finish within 90 seconds."
exit 1
