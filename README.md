# OliLife

Polska, instalowalna aplikacja webowa (PWA) do dziennika karmienia, snu i rozwoju dziecka. Działa lokalnie i może synchronizować dziennik między zalogowanymi członkami jednej rodziny przez Firebase.

## Publikacja na GitHub Pages

Prześlij pliki z tego folderu do głównego katalogu repozytorium. W GitHub wybierz **Settings → Pages → Deploy from a branch → `main` → `/(root)` → Save**. Po wdrożeniu GitHub pokaże adres strony. Nie przesyłaj danych dziecka ani kopii JSON do repozytorium.

## Konto rodzinne i synchronizacja

W zakładce **Więcej → Konto i synchronizacja** można utworzyć konto e-mail/hasło. Właściciel tworzy rodzinę i jednorazowy kod zaproszenia ważny 24 godziny; drugi rodzic tworzy własne konto i wpisuje kod. Przekazuj go prywatnie — każdy, kto go pozna, może dołączyć.

Przy tworzeniu rodziny aplikacja pyta osobno, czy przenieść lokalny profil i wpisy. Przy dołączaniu istniejące dane tego urządzenia są zachowywane w lokalnej kopii; można je później **dodać** do rodziny bez zastępowania jej wpisów. Nie wysyłaj pliku kopii ani danych dziecka do repozytorium.

Firestore korzysta z lokalnego cache i kolejki zapisów: wcześniej załadowane dane oraz zmiany są dostępne offline, a oczekujące zapisy synchronizują się po powrocie internetu. Poza domowym Wi‑Fi potrzebne jest dowolne połączenie z internetem, np. dane komórkowe. Równoczesna edycja tego samego wpisu z dwóch urządzeń może zakończyć się zastosowaniem ostatniego zapisu.

Reguły `firestore.rules` ograniczają dostęp do zalogowanych członków rodziny. Zostały wdrożone do projektu `olilife`; po ich zmianie wdrażaj je poleceniem `firebase deploy --only firestore:rules --project olilife`. Klucz Firebase w `firebase-config.js` jest identyfikatorem aplikacji webowej, nie hasłem; prywatność danych zapewniają reguły dostępu. To nie jest szyfrowanie end-to-end.

Wersja Android APK sprawdza GitHub Releases przy uruchomieniu i informuje o nowszej wersji. Pobranie i instalację musi potwierdzić użytkownik w Androidzie; aplikacja nie aktualizuje się po cichu.

Przed publikacją na GitHub Pages dodaj host strony w **Firebase Console → Authentication → Settings → Authorized domains** (np. `twoj-login.github.io`; wpisz sam host, bez ścieżki repozytorium). `localhost` służy do testów lokalnych.

## Prywatność i ograniczenia

Dziennik jest zapisywany lokalnie i — po połączeniu z rodziną — także w Firestore. Numer WhatsApp i link YouTube z zakładki „Połącz” pozostają lokalne. Otwierając WhatsApp lub odtwarzacz YouTube, łączysz się z tymi zewnętrznymi usługami. Zabezpiecz telefon blokadą ekranu; wylogowanie usuwa aktywny widok danych z aplikacji na tym urządzeniu, ale lokalna kopia migracyjna może pozostać w jego pamięci.

Zakładka „Połącz” otwiera czat WhatsApp — połączenie głosowe trzeba ręcznie rozpocząć lub odebrać w WhatsApp. Aplikacja nie przejmuje audio, nie odbiera automatycznie i nie jest nianią elektroniczną. Odtwarzacz YouTube wymaga internetu; odtwarzanie po zablokowaniu ekranu nie jest gwarantowane.

Aplikacja nie jest natywnym APK ani nianią elektroniczną i nie zastępuje konsultacji pediatrycznej.
