# Deploying DataClean Studio on Oracle Cloud Free Tier + GitHub CI/CD

## Part 1: CI Works Immediately (Before You Even Create the Oracle VPS)

1. Push the new `.github/workflows/ci-cd.yml` and `deploy/` files to GitHub.
2. On every push to `main` or `dataclean_01`, GitHub Actions automatically:
   - Runs `pytest` on `backend/tests/`
   - Runs `npm run typecheck` and `npm run build` on `frontend/`
3. The `deploy` job stays **skipped** until you set the GitHub repository variable `DEPLOY_TO_ORACLE=true` in Part 3.

---

## Part 2: One-Time Oracle Cloud Free Tier Ubuntu Setup

### 1. Open Ports 80 & 443 in Oracle Cloud Console (OCI)
1. Go to **Networking → Virtual Cloud Networks → your VCN → Security Lists → Default Security List**.
2. Add **Ingress Rules**:
   - Source CIDR: `0.0.0.0/0`, IP Protocol: `TCP`, Destination Port Range: `80`
   - Source CIDR: `0.0.0.0/0`, IP Protocol: `TCP`, Destination Port Range: `443`

### 2. SSH into Your Ubuntu VM and Install Packages
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y python3-venv python3-pip nginx certbot python3-certbot-nginx rsync curl

# Open ports 80 & 443 in Oracle Ubuntu firewall (iptables / ufw)
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save 2>/dev/null || true
```

### 3. Prepare App Directory & Service Restart Permission
```bash
sudo mkdir -p /opt/datacleanapp/backend /opt/datacleanapp/frontend/dist /opt/datacleanapp/deploy
sudo chown -R ubuntu:ubuntu /opt/datacleanapp

echo "ubuntu ALL=(ALL) NOPASSWD: /usr/bin/systemctl restart dataclean, /bin/systemctl restart dataclean" | sudo tee /etc/sudoers.d/dataclean-deploy
sudo chmod 440 /etc/sudoers.d/dataclean-deploy
```

### 4. Install systemd Service and Nginx Config
Once your first deploy syncs `/opt/datacleanapp`, or after copying `deploy/` files onto the server:
```bash
sudo cp /opt/datacleanapp/deploy/dataclean.service /etc/systemd/system/dataclean.service
# (Or copy the contents of deploy/dataclean.service directly)
sudo systemctl daemon-reload
sudo systemctl enable dataclean

sudo cp /opt/datacleanapp/deploy/nginx-dataclean.conf /etc/nginx/sites-available/dataclean
sudo ln -sf /etc/nginx/sites-available/dataclean /etc/nginx/sites-enabled/dataclean
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```
*(Note: Update `server_name` in `nginx-dataclean.conf` and `ALLOWED_ORIGINS` in `dataclean.service` if you use a domain other than `datacleanapp.com`.)*

### 5. Enable Free HTTPS (After Pointing Your Domain `A` Records to Oracle IP)
```bash
sudo certbot --nginx -d datacleanapp.com -d www.datacleanapp.com
```

---

## Part 3: Connect GitHub Actions to Your Oracle VPS

In your GitHub repository: **Settings → Secrets and variables → Actions**:

1. Under **Secrets → Repository secrets**, add:
   - `ORACLE_HOST`: Your Oracle VM public IPv4 address
   - `ORACLE_USER`: `ubuntu`
   - `ORACLE_SSH_KEY`: Your private SSH key contents (matching the public key in `~/.ssh/authorized_keys` on the Oracle VM)
2. Under **Variables → Repository variables**, add:
   - `DEPLOY_TO_ORACLE`: `true`

Now every push or merge to `main` will automatically test, build, deploy to Oracle VPS, restart Uvicorn, and verify `/api/health`.
