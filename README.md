# Ríša: Block Adventure 2D – v1.3.5 VOICE DIALOGUES

Navazuje na v1.3.4 / v1.3.3 SINGLE MUSIC + LONGER TEXT.

## Nově
- při každé herní hlášce nebo příběhovém textu se hudba pozastaví
- pokud zařízení nabízí kvalitní český Google/Microsoft/Natural/Neural hlas, text se přečte nahlas
- pokud kvalitní hlas nalezen není, hra schválně nepoužije robotický fallback
- Jirichu, Krteček, Jirkochu, žlutý kamarád a vypravěč mají rozdílný profil hlasu
- dialogy používají přirozenější pozdravy „Ahoj Ríšo“ a „Ahoj méďo“
- po skončení hlášky se Ricardo Na Pláži automaticky vrátí
- při mluveném dialogu nehrají krátké syntetické SFX přes hlas

## Poznámka k hlasům
Hlasový engine používá Web Speech API konkrétního telefonu/PC. Hra vybírá jen české hlasy,
které podle názvu odpovídají kvalitnějším Google/Microsoft/Natural/Neural/Premium hlasům.
Pokud takový hlas v prohlížeči není, dialog zůstane jen textový.

Na úvodní obrazovce se zobrazí, zda byl vhodný hlas nalezen.

## Spuštění
Rozbal ZIP a otevři `index.html`, nebo nahraj obsah na GitHub Pages.
Na mobilu je doporučený Chrome/Edge s nainstalovanými českými hlasovými službami.

## GitHub Pages
Nahraj obsah ZIPu do rootu repozitáře a použij:
Settings → Pages → Deploy from a branch → main → /(root)

## Test hlasů
Na úvodní obrazovce je tlačítko `🎙️ TEST HLASŮ`.
Je aktivní pouze tehdy, když prohlížeč našel český hlas, který prošel kvalitativním filtrem.
Přehraje krátce Jirichu, Krtečka, Jirkochu a žlutého kamaráda ještě před spuštěním hry.
