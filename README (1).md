# Yugen server: install, check, run

Your own database and API. Runs on your machine only. Nothing here talks to Anthropic or any outside service.
Files: `server.py` (the program), `requirements.txt` (2 libraries), `test_server.py` (43 automatic checks), `audit.py` (code scanner), `SHA256SUMS` (file fingerprints).

## 1. Check the files before running anything
```
cd yugen-server
sha256sum -c SHA256SUMS         # every line must say OK. Also compare the server.py hash with the one in the chat.
python3 audit.py server.py      # must match the expected output below
```
Expected audit output: network/exec modules imported: **none**; risky calls: **none**; hard coded urls/ips/keys: **none**; 17 routes, 3 PUBLIC (health, blog list, assessment submit), the rest need the admin token or a client link token.
If a hash differs, the audit lists a network library, or anything looks different: STOP and do not run it.
Read `server.py` (335 lines, plain Python) or have someone you trust read it. The tests were written by the same author, so they prove what was thought of, not everything.

## 2. Install (Fedora)
```
python3 -m venv venv && source venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
pip install pip-audit && pip-audit     # known vulnerabilities in the libraries. Flask, gunicorn, Werkzeug or Jinja2 flagged = update them first
```

## 3. Run the tests
```
python test_server.py                  # expect: 43 PASS lines and "FAILURES: 0"
```
Turn Wi-Fi/Ethernet off and run it again. It still passes, which shows it needs no internet.

## 4. First run
```
python server.py init                  # prints your admin token ONCE. Save it in a password manager. Never paste it into a chat.
chmod 700 data
python server.py serve                 # leave this terminal open
```
In a second terminal:
```
curl http://127.0.0.1:8080/api/health            # {"ok":true}
curl -i http://127.0.0.1:8080/api/admin/clients   # must answer 401 (no key, no access)
ss -ltn | grep 8080                                # must show 127.0.0.1:8080, never 0.0.0.0
ss -tnp | grep -i python                           # must show no connections to other machines
```
Lost the token: `python server.py rotate-admin` (the old one stops working). Production command (tested): `gunicorn -b 127.0.0.1:8080 server:app`.
Ten wrong tokens from one address locks that address out for 15 minutes. That is intended.

## 5. Backups and disk
```
sudo dnf install sqlite
sqlite3 data/yugen.db ".backup 'backup-$(date +%F).db'"     # copy it to an encrypted USB, then test a restore once
lsblk -f                                                      # your main disk should show crypto_LUKS (full disk encryption)
```
If the disk is not encrypted, a stolen machine means readable client health data. Fix that before real clients.

## 6. Go live only when ALL of these are true
1. Sections 1 to 5 pass on your own machine, you hold the admin token, and a backup restore has worked.
2. System updated (`sudo dnf upgrade`) and firewall on (`sudo firewall-cmd --state` says running).
3. The website side is built and tested: client portal page, assessment posting here, Journal reading from here, admin screen kept on your computer. NOT built yet.
4. HTTPS is in front. Your site is https, so browsers refuse to talk to a plain http server, and tokens must never travel unencrypted. Never expose port 8080 directly. Reaching your home machine from the internet depends on your connection: router port forwarding plus a domain and a TLS proxy (fully yours, only if your provider gives you a reachable address), a small rented server running this same code, or a tunnel service (easiest, but a third party relays the traffic). Decide this at that stage.
5. `ALLOWED_ORIGINS` is set to your site address only. `TRUST_PROXY=1` only when behind your own proxy.
6. One trial week with a test client (yourself, over mobile data) before any real client.
7. Privacy policy updated: data is now stored on your own server (retention, deletion on request, what happens in a breach).
8. Keep the email route as backup until the new route has proven itself.
