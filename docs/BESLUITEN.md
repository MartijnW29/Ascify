# Ascify: besluiten

Alles wat samen is besloten, met datum. Nieuwe keuzes komen onderaan.

## 08-12-2026

**Wat het is:** een geavanceerde ASCII-art maker voor afbeeldingen, video's en live camerabeeld.

**Platform:** desktop-app voor Windows, gebouwd met Tauri (Rust-kern + web-UI).

**Teams/virtuele camera:** meteen een eigen Windows 11-camera ("Ascify Camera"), zonder OBS.

**Functies (gekozen):**
- Bronnen: afbeelding, video, camera
- Instellingen: kleur/zwart-wit, grootte, contrast en meer
- Eigen tekens en lettertypes
- Tekst-modus: eigen tekst of woordenlijst vormt het beeld
- Extra tekenstijlen: braille, blokjes, emoji, randdetectie, dithering
- Export: PNG, GIF, MP4, tekst, HTML
- Presets
- Opnemen

**Taal van de app:** Engels en Nederlands, wisselbaar.

**Stijl:** "Arctisch alarm": ijsblauwe interface (#7fdcff / #c8f1ff op #020a14), rood (#ff2a40) alleen voor opnemen en live, neon-gloed, HUD-hoekjes.
- Extra wisselbare thema's uit de rood/ijs-reeks (o.a. Rood alarm puur, IJs-neon puur, Vuur en ijs).
- Lettertype: mix, een strak sans-lettertype voor tekst, monospace voor getallen, labels en tekens.

**Hoofdscherm:** groot beeld in het midden, instellingenpaneel rechts met inklapbare groepen (Render, Characters, Color, Output), bovenbalk met bron-schakelaar (Camera/Image/Video), Presets, Export en REC, statusbalk onderin (virtual cam, kolommen x rijen, FPS, taal).
- Eigen titelbalk (geen Windows-rand).
- Subtiele animaties: zachte gloed bij hover, vloeiende overgangen, knipperende REC-stip.

**Techniek:** Tauri + Svelte, ASCII-weergave via de GPU (WebGL), voor 60 fps met gloed.

**Opstarten:** korte opstartanimatie (ASCIFY-logo dat in ASCII opbouwt, ~1 s), stijl "Ontcijferen" (willekeurige tekens die vastklikken, gloedflits). Speelt elke keer, overslaan met klik of toets. De andere 20 stijlen staan in `src/lib/splash/anims.ts`.

**Versie 1:** camera + afbeelding live met de kerninstellingen. Daarna de virtuele camera, daarna de rest.

**Virtuele camera ("Ascify Camera"):**
- Altijd te kiezen in Teams. Is Ascify gesloten, dan toont hij een rustig ASCIFY-pauzebeeld.
- Resolutie instelbaar in Output (720p of 1080p, standaard 720p), 30 fps.
- Naar Teams gaat het beeld nooit gespiegeld. De Mirror-instelling geldt alleen voor de weergave in de app.
- Installeren via een knop in Output, eenmalig met adminvraag (UAC).

**Lettertypes:** Inter (tekst), IBM Plex Mono (getallen, labels, ASCII-tekens; ook standaard voor het beeld), Orbitron (logo en groepskoppen).

**Werkwijze:** bij elke stap worden alle vragen gesteld. Er wordt nooit gepusht zonder te vragen.

**Export (08-12):**
- Menu onder de Export-knop in de bovenbalk: PNG, tekst, HTML, GIF en MP4, daarna het Windows-opslagvenster.
- Grootte kiesbaar 1x/2x/4x (standaard 2x) van het beeld op het scherm. MP4 maximaal 4K, GIF maximaal 2560 px aan de lange kant.
- PNG precies zoals in beeld, met kleuren, gloed en achtergrond.
- HTML: echte, selecteerbare tekst met kleur per teken en gloed via CSS; het lettertype zit erin.
- GIF en MP4 op 30 fps. Video: de hele video, frame voor frame. Camera: clip van 3, 5 of 10 s (standaard 5) na aftellen 3-2-1. Bij een afbeelding zijn GIF/MP4 uit.

## Opnemen / REC (08-12)

- REC neemt live het ASCII-beeld op, zonder tijdslimiet; de teller loopt in een rode pil rechtsboven.
- Stoppen: REC-knop, ■ in de pil, Esc. Ctrl+R start/stopt.
- Formaat kiesbaar via ▾ naast REC: MP4 (standaard) of GIF. Gebruikt dezelfde schaal (1×/2×/4×) als Export.
- Opslaan automatisch in `Video's\Ascify` (bestaande naam krijgt -2, -3 …), daarna toast met "Toon in map".
- MP4 wordt tijdens het opnemen gecodeerd en direct naar schijf gestreamd (geen fast start), dus lange opnames lopen het geheugen niet vol. Loopt de encoder achter, dan valt een frame weg in plaats van dat het beeld hapert.
- GIF wordt live in een worker gecodeerd; framegrootte max 960 px lange zijde zodat 30 fps haalbaar blijft. Vertragingen volgen de echte tijd.
- Microfoon schakelbaar (Output-paneel en REC-menu), standaard uit; alleen voor MP4. Geen microfoon → opname gaat door zonder geluid.
- Slider-wijzigingen tijdens een opname worden meegenomen.

## Camera-invoer (08-12)

- Keuze "Invoer" bovenaan het paneel zodra de Camera-tab actief is, altijd zichtbaar, ook bij één camera. Zonder camera staat er "Geen camera gevonden".
- Standaard kiest Ascify een echte webcam; virtuele camera's (NVIDIA Broadcast, OBS, Windows Virtual Camera …) alleen als er geen echte is. Een camera die je zelf kiest blijft gekozen, ook na herstart, zolang hij aangesloten is.
- Ascify's eigen "Ascify Camera" staat niet in de lijst, anders leest de app zichzelf in.
- Camera in- of uitgeplugd: de lijst werkt zich bij; valt de gekozen camera weg, dan pakt Ascify een andere.
- Camera bezet door een andere app: melding met die uitleg, en je kunt een andere invoer kiezen.
## Mooiere tekens en meer kolommen (08-12)

- Kolommen gaan tot 1500 (was 400). Martijn wilde er minimaal 1000.
- Tekens staan elk in een eigen laag van een texture-array, met mipmaps, en worden op 64px getekend. Daardoor blijven kleine tekens bij veel kolommen rustig (geen flikkeren of moiré) en zijn ze scherp in een 4×-export.
- Nieuwe schakelaar "Cellen vullen". Alle tekens krijgen één gezamenlijke schaal, berekend uit de vereniging van hun inktvakken. Letters raken elkaar dan, zonder gaten. Er wordt niet per teken uitgerekt: daarmee werden `.` en `-` volle blokjes, en Martijn wil letters, geen pixels.
- Braille is geprobeerd en weer weggehaald: "dit is gewoon pixels, lelijk, houd het bij letters".

## Presets (08-12)

- De knop Presets opent kant-en-klare looks (Arctic, Matrix, Amber terminal, Synthwave, Krant, Vol kleur, Fijn detail, IJsblokken). Geen eigen presets opslaan en geen sneltoetsen: dat koos Martijn.
- Een preset zet alleen het uiterlijk: kolommen, helderheid, contrast, gamma, gloed, omkeren, tekenset, cellen vullen, lettertype, kleurmodus en kleuren. Bron, camera, uitvoer en app-instellingen blijven staan.
- De look die exact overeenkomt met de huidige instellingen licht op in het menu.
- Tekens mengen nu naar hun kleur toe in plaats van erbij op te tellen. Daardoor werkt donkere inkt op een lichte achtergrond (Krant). Op donkere achtergronden ziet het er hetzelfde uit. De HTML-export gebruikt dezelfde menging.

## Webversie (08-12)

- Smart App Control op PC-MARTIJN-MAM blokkeert elke ongetekende installer. Martijn zet het niet uit en laat niet tekenen. Daarom draait Ascify daar als webversie.
- Cloudflare Pages-project "ascify" → https://ascify.pages.dev, gekoppeld aan GitHub MartijnW29/Ascify. Elke push naar main wordt automatisch gedeployd (`npm run build`, uitvoer `build`, NODE_VERSION=24).
- De site staat voorlopig open. Cloudflare Access (Zero Trust Free) vraagt een betaalkaart. Martijn koos "Leave it open for now". Een wachtwoord via een Pages Function blijft mogelijk zonder kaart.
- In de browser zijn de vensterknoppen verborgen. De virtuele camera voor Teams werkt alleen in de geïnstalleerde app.

## Standaardlook (08-12)

- Standaard is nu tekenset Gedetailleerd en kleurmodus Origineel (was Klassiek + Thema). Martijn koos dit.
- Wie nog op de oude standaard stond, schuift mee (instellingen versie 3). Wie zelf iets anders had gekozen, houdt dat.
- De preset Arctic blijft de oude look (Klassiek + Thema) en is dus niet meer de standaard.
- Klik op het getal naast een schuifregelaar (bijv. Kolommen) om de waarde te typen. Enter of wegklikken zet hem, Escape annuleert. De waarde wordt binnen het bereik gehouden.
- Standaard gloed is 0% (was 60%). Wie nog op 60% stond, schuift mee (instellingen versie 4). Presets houden hun eigen gloed.
- Spiegelen werkt nu ook voor afbeelding en video, met een eigen schakelaar (standaard uit). De camera houdt zijn eigen spiegel (standaard aan), zodat een foto niet ongevraagd omdraait.
