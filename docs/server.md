# Multiplayer-Server betreiben

Zum Online-Spielen braucht ihr einen gemeinsamen Server. Er verteilt nur Räume, Startzeit und Punkte. Lieder überträgt er nicht, die braucht jeder selbst. Es wird nichts gespeichert: Nach einem Neustart sind alle Räume weg.

Du brauchst [Docker](https://docs.docker.com/get-docker/) ab Version 27 mit Compose und dieses Repo:

```bash
git clone https://github.com/Raphi2k9/GuitarHeroFake.git
cd GuitarHeroFake
```

| Wo | Wer kann mitspielen | Adresse im Spiel |
|---|---|---|
| [Im LAN](#nur-im-lan-testen) | alle im selben Netzwerk | `ws://192.168.x.y` |
| [Zu Hause](#zu-hause-mit-freunden-über-das-internet) | alle mit deiner Domain | `wss://deine-domain` |
| [Mietserver](#auf-einem-kleinen-mietserver) | alle mit deiner Domain | `wss://deine-domain` |

Die Adresse trägt jeder Spieler in den Einstellungen des Spiels als Serveradresse ein.

## Nur im LAN testen

```bash
docker compose up --build -d
```

- Auf demselben Rechner ist die Adresse `ws://localhost`.
- Für andere im Netzwerk ist es `ws://` und die IP-Adresse dieses Rechners. Die zeigt `ip addr` (Linux) oder `ipconfig` (Windows).
- Antwortet `http://localhost/health` im Browser mit `ok`, läuft der Server.

Die Verbindung ist hier nicht verschlüsselt. Für das Internet nimm eine Domain wie unten.

## Zu Hause, mit Freunden über das Internet

1. **Domain:** Du brauchst einen Namen, der auf deinen Anschluss zeigt. Ändert sich deine IP-Adresse öfter, nimm einen DynDNS-Dienst, viele Router haben einen eingebaut.
2. **Router:** Leite die Ports **80** und **443** (TCP) an den Rechner mit Docker weiter. Port 80 wird für das Zertifikat gebraucht.
3. **Domain eintragen:** Lege neben `docker-compose.yml` eine Datei `.env` an, mit deiner Domain:
   ```
   DOMAIN=spiel.example.org
   ```
4. **Starten:**
   ```bash
   docker compose up --build -d
   ```

Caddy holt und erneuert das Zertifikat selbst. Die Adresse im Spiel ist dann `wss://spiel.example.org`.

Manche Anschlüsse haben keine eigene öffentliche IPv4-Adresse (DS-Lite, CGNAT). Dann kommt über IPv4 niemand herein und ein kleiner Mietserver ist einfacher.

## Auf einem kleinen Mietserver

Der kleinste Linux-Server eines Anbieters genügt.

1. Docker installieren und das Repo holen, siehe oben.
2. Beim Domain-Anbieter einen A-Eintrag auf die IP-Adresse des Servers setzen, bei IPv6 zusätzlich einen AAAA-Eintrag.
3. In der Firewall die Ports 80 und 443 (TCP) öffnen.
4. `.env` anlegen und starten, wie bei „Zu Hause“ in Schritt 3 und 4.

Nach einem Neustart des Rechners startet der Server von selbst wieder.

## Bedienen

| Aufgabe | Befehl |
|---|---|
| Zustand ansehen | `docker compose ps` |
| Meldungen ansehen | `docker compose logs -f` |
| Aktualisieren | `git pull && docker compose up --build -d` |
| Beenden | `docker compose down` |

Beim Aktualisieren und Beenden fliegen alle aus ihren Räumen. Spiel und Server müssen zusammenpassen, sonst meldet das Spiel verschiedene Versionen.

## Wenn es nicht klappt

- **Port 80 oder 443 ist belegt:** Auf dem Rechner läuft schon ein Webserver. Beende ihn oder leite dort selbst auf den Server weiter, siehe unten.
- **Kein Zertifikat:** `docker compose logs caddy` zeigt den Grund. Meist zeigt die Domain noch nicht auf den Rechner oder Port 80 ist nicht erreichbar.
- **Verbindung wird abgelehnt:** Pro Adresse sind 50 Verbindungen gleichzeitig erlaubt.

## Ohne Caddy

Läuft schon ein eigener Webserver, genügt der Server allein:

```bash
docker build -t guitarherofake-server .
docker run -d --restart unless-stopped -p 127.0.0.1:8080:8080 -e TRUST_PROXY=1 guitarherofake-server
```

`TRUST_PROXY=1` heißt: Die Adresse der Spieler steht im letzten Eintrag von `X-Forwarded-For`. Der Webserver davor muss diesen Eintrag selbst setzen und WebSockets weiterleiten.

- **Mit** Webserver davor muss `TRUST_PROXY=1` gesetzt sein, sonst gelten die Grenzen pro Adresse für alle Spieler zusammen.
- **Ohne** Webserver davor darf es nicht gesetzt sein, sonst kann jeder seine Adresse fälschen.
