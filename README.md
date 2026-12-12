# Fitness – osobná PWA

Offline webová appka pre iPhone: tréning, výživa, denník cyklu, zdravotné údaje.

- Čisté HTML, CSS a JavaScript, bez frameworku a bez build kroku.
- Žiadny server, účty, analytika ani externé služby. Dáta sú len v zariadení (IndexedDB).
- Záloha: export a import súboru `.json` (Viac → Záloha dát).
- Odporúčania len z overených zdrojov – zoznam s citáciami je v `js/sources.js`
  a v appke na obrazovke Viac → Zdroje.

Appka neposkytuje lekársku radu.

## Lokálne spustenie

```
python3 -m http.server 8080
```

a otvor http://localhost:8080
