import subprocess
import time
import requests

def main():
    # Start Next.js server
    proc = subprocess.Popen(
        ["node", "node_modules/.bin/next", "dev"],
        cwd="/home/z/my-project",
        stdout=open("/home/z/my-project/dev.log", "a"),
        stderr=subprocess.STDOUT
    )
    
    print(f"Started server with PID {proc.pid}")
    
    # Wait for server to start
    time.sleep(10)
    
    # Keep server alive
    while True:
        try:
            # Ping server
            requests.get("http://localhost:3000", timeout=5)
        except:
            pass
        
        # Check if process is alive
        if proc.poll() is not None:
            print("Server died, restarting...")
            proc = subprocess.Popen(
                ["node", "node_modules/.bin/next", "dev"],
                cwd="/home/z/my-project",
                stdout=open("/home/z/my-project/dev.log", "a"),
                stderr=subprocess.STDOUT
            )
        
        time.sleep(5)

if __name__ == "__main__":
    main()
