# OliLife

Polska, instalowalna aplikacja webowa (PWA) do dziennika karmienia, snu i rozwoju dziecka. Działa lokalnie i może synchronizować dziennik między zalogowanymi członkami jednej rodziny przez Firebase.

## Publikacja na GitHub Pages

Prześlij pliki z tego folderu do głównego katalogu repozytorium. W GitHub wybierz **Settings → Pages → Deploy from a branch → `main` → `/(root)` → Save**. Po wdrożeniu GitHub pokaże adres strony. Nie przesyłaj danych dziecka ani kopii JSON do repozytorium.

## Konto rodzinne i synchronizacja

Konto e-mail/hasło można utworzyć na pierwszym ekranie, a później zalogować się także w **Więcej → Konto i synchronizacja**. Właściciel tworzy rodzinę i jednorazowy kod zaproszenia ważny 24 godziny; drugi rodzic tworzy własne konto i wpisuje kod. Przekazuj go prywatnie — każdy, kto go pozna, może dołączyć.

Na niezalogowanym urządzeniu ekran logowania pojawia się jako pierwszy. Po zalogowaniu bez rodziny można utworzyć rodzinę albo od razu wpisać kod zaproszenia. Zalogowani użytkownicy wracają bezpośrednio do dziennika. Można też pominąć logowanie i korzystać z dziennika wyłącznie lokalnie — bez synchronizacji. Wybór trybu lokalnego jest pamiętany na urządzeniu, a konto można później połączyć w **Więcej → Konto i synchronizacja**.

Przy tworzeniu rodziny aplikacja pyta osobno, czy przenieść lokalny profil i wpisy. Przy dołączaniu istniejące dane tego urządzenia są zachowywane w lokalnej kopii; można je później **dodać** do rodziny bez zastępowania jej wpisów. Nie wysyłaj pliku kopii ani danych dziecka do repozytorium.

Firestore korzysta z lokalnego cache i kolejki zapisów: wcześniej załadowane dane oraz zmiany są dostępne offline, a oczekujące zapisy synchronizują się po powrocie internetu. Poza domowym Wi‑Fi potrzebne jest dowolne połączenie z internetem, np. dane komórkowe. Równoczesna edycja tego samego wpisu z dwóch urządzeń może zakończyć się zastosowaniem ostatniego zapisu.

Reguły `firestore.rules` ograniczają dostęp do zalogowanych członków rodziny. Zostały wdrożone do projektu `olilife`; po ich zmianie wdrażaj je poleceniem `firebase deploy --only firestore:rules --project olilife`. Klucz Firebase w `firebase-config.js` jest identyfikatorem aplikacji webowej, nie hasłem; prywatność danych zapewniają reguły dostępu. To nie jest szyfrowanie end-to-end.

Wersja Android APK sprawdza GitHub Releases przy uruchomieniu i informuje o nowszej wersji. Pobranie i instalację musi potwierdzić użytkownik w Androidzie; aplikacja nie aktualizuje się po cichu.

## Motyw, oś dnia i rozwój

- Motyw biały, zielony, niebieski lub czarny wybiera się w **Więcej → Kolor motywu**; ustawienie jest osobne dla każdego urządzenia.
- Motyw czarny używa neutralnych, ciemnoszarych powierzchni. Logo OliLife ma twarz dziecka z delikatnym mrugnięciem w nagłówku; ta sama twarz jest ikoną na pulpicie Androida (statyczną, bez animacji).
- Zakładka **Dziś** pokazuje zawsze bieżący dzień. Wcześniejsze dni przegląda się i uzupełnia w **Historii**. Stoper drzemki może liczyć od wcześniejszej godziny, a jego początek można poprawić.
- Oś dnia i historia pokazują wpisy według czasu, w tym początek i koniec drzemki oraz rozpoczęcie snu nocnego, pobudki, ponowne zaśnięcie, karmienia i koniec snu. Z osi można edytować lub usunąć także koniec drzemki, karmienie nocne, pobudkę, ponowne zaśnięcie i zakończenie snu nocnego.
- Zakładka **Rozwój** ma suwak wieku 0–60 miesięcy. Siatka WHO dla wybranej krzywej pokazuje medianę i obszar od −2 do +2 SD; własne pomiary są nakładane na wykres, gdy w profilu wpisano datę urodzenia. To odniesienie, nie „należna” waga ani diagnoza.
- Opis żywienia podaje ogólną częstotliwość posiłków uzupełniających WHO (6–23 mies.) oraz przykładowe ilości do zaoferowania oparte na WHO guidance; są orientacyjne, nie obowiązkowe. Nie wyznacza liczby karmień mlekiem ani indywidualnego jadłospisu.

Polskie omówienia: [NCEŻ PZH — Rozszerzanie diety niemowląt – co warto o nim wiedzieć (2026)](https://ncez.pzh.gov.pl/dzieci-i-mlodziez/rozszerzanie-diety-niemowlat-co-warto-o-nim-wiedziec/) i [NCEŻ PZH — Żywienie zdrowych niemowląt – zaktualizowane wytyczne (2021)](https://ncez.pzh.gov.pl/dzieci-i-mlodziez/zywienie-zdrowych-niemowlat-zaktualizowane-wytyczne/). Dokumenty źródłowe: [WHO Child Growth Standards — weight-for-age](https://www.who.int/tools/child-growth-standards/standards/weight-for-age), [WHO complementary feeding guideline (2023)](https://www.who.int/publications/i/item/9789240081864) oraz [WHO guiding principles for complementary feeding](https://www.who.int/publications/i/item/924154614X). Dane miesięczne na wykresie pochodzą z oficjalnych tabel z-scores WHO dla 0–5 lat.

Przed publikacją na GitHub Pages dodaj host strony w **Firebase Console → Authentication → Settings → Authorized domains** (np. `twoj-login.github.io`; wpisz sam host, bez ścieżki repozytorium). `localhost` służy do testów lokalnych.

## Prywatność i ograniczenia

Dziennik jest zapisywany lokalnie i — po połączeniu z rodziną — także w Firestore. Numer WhatsApp z zakładki „Połącz” jest zapisywany osobno na każdym telefonie i nie jest synchronizowany: każdy rodzic wpisuje numer drugiego. Linki YouTube i Spotify są zapisywane lokalnie, a po połączeniu z rodziną również w profilu rodziny. Otwierając zewnętrzne usługi, łączysz się bezpośrednio z nimi. Zabezpiecz telefon blokadą ekranu; wylogowanie usuwa aktywny widok danych z aplikacji na tym urządzeniu, ale lokalna kopia migracyjna może pozostać w jego pamięci.

Zakładka „Połącz” otwiera czat WhatsApp — połączenie głosowe trzeba ręcznie rozpocząć lub odebrać w WhatsApp. Link YouTube lub Spotify otwiera daną usługę; YouTube i Spotify można też odtworzyć w osadzonym odtwarzaczu. W APK jest to osobny panel na dole ekranu, bez dostępu do funkcji telefonu; OliLife nie przyjmuje danych logowania do tych usług. Spotify obsługuje odtwarzanie we własnej aplikacji; dostępne funkcje zależą od planu Spotify. Aplikacja nie jest nianią elektroniczną.

„Kołysanka z pliku” (tylko APK Android) odtwarza w pętli plik wybrany z pamięci telefonu, także w tle. Plik nie jest wysyłany ani dołączany do repozytorium. Odtwarzacz nie prosi o audio focus, aby mógł grać obok rozmowy WhatsApp, ale nie jest to gwarantowane i zależy od telefonu.

„Latarka” (tylko APK Android) włącza lampę telefonu. Regulacja jasności wymaga Androida 13+ i telefonu, który ją udostępnia. Podczas rozmowy wideo system może zablokować latarkę.

Temperatura w pokoju (tylko APK) pochodzi z Home Assistant: aplikacja odczytuje jeden wybrany czujnik przez REST API. Adres i token są zapisane wyłącznie w telefonie; nie trafiają do Firebase, kopii danych ani repozytorium. Nieszyfrowane HTTP jest dozwolone tylko dla adresów w sieci domowej.

Zakładka **Rytm** pokazuje podsumowanie dnia i wykresy z wybranej liczby dni (2–180). Wszystko liczy się w telefonie, w `stats.js`. Wpis głosem lub tekstem rozumie `voice.js`; mowę zamienia na tekst usługa telefonu lub przeglądarki, a zapis zawsze wymaga potwierdzenia. APK ma też widżet „Ile minęło”, dwa kafelki szybkich ustawień i skróty ikony. Widżet zna wpisy z ostatniego otwarcia aplikacji.

Testy: `node --test tests/olilife.test.js`. Kod aplikacji na Androida jest w osobnym, prywatnym repozytorium.

Usunięcie kołysanki z biblioteki nie usuwa pliku pobranego na telefon; taki plik kasuje się osobno na tym telefonie. Prywatna biblioteka „Nasze kołysanki” przechowuje pliki audio w Firestore rodziny (`families/{id}/lullabies`, części po 900 000 B). Dostęp mają tylko członkowie rodziny. Limity w aplikacji: 60 MB na plik i 500 MB łącznie.

„Zdrowie” zawiera zapisy leków i temperatury, wizyty z przypomnieniami (powiadomienia tylko w APK, planowane osobno na każdym telefonie) oraz raport dla pediatry drukowany do PDF. Aplikacja nie wylicza dawek ani odstępów między lekami.

Zmiany `firestore.rules` trzeba wdrożyć przed wydaniem wersji, która z nich korzysta.

Wersja webowa jest PWA, a Android jest osobnym APK-em Capacitor z interfejsem uruchamianym wewnątrz aplikacji (bez paska Chrome). Żadna wersja nie jest nianią elektroniczną ani nie zastępuje konsultacji pediatrycznej.
