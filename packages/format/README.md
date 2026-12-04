# @jaykksingh/format

Formatting with no runtime dependencies, for money, dates and venue-timezone time.

```bash
npm install @jaykksingh/format
```

## Money

The market symbol comes first, thousands are grouped, and cents show only when there are any.

```ts
formatMoney(4860, 'USD');                     // '$4,860'
formatMoney(12.5, 'USD');                     // '$12.50'
formatMoney(25, 'USD', { cents: 'always' });  // '$25.00'
formatCents(123450, 'INR');                   // '₹1,234.50'
formatRate(25, 'USD');                        // '$25/hr'
formatMoneyCompact(1_250_000, 'USD');         // '$1.3M'
currencySymbol('INR');                        // '₹'
setCurrencySymbolOverrides([{ currency: 'CAD', currency_symbol: 'C$' }]);
```

Always pass the currency the API returned for the row. A missing amount renders as `—`.

## Dates

```ts
formatDateOnlyUs('1971-04-18');   // '04-18-1971' (re-ordered as text, never parsed)
parseDateOnlyLocal('1971-04-18'); // Date on the local calendar, not UTC midnight
toDateOnly(new Date());           // 'YYYY-MM-DD' for a payload
formatDate(d);                    // 'Tue, Jan 13, 2026'
formatTime(d);                    // '8:30 AM'
```

## Venue time

A timestamp without `Z` or an offset is the venue's wall clock. Never pass it to `new Date()`.

```ts
const tz = 'America/New_York';
storedTimeToInstantMs('2026-09-26T09:40:00', tz); // the real instant, for timers and sorting
formatStoredTime('2026-09-26T09:40:00', tz);      // '9:40 AM'
formatShiftTime(instant, tz);                     // '9:40 AM EDT'
venueDayKey(new Date(), tz);                      // 'YYYY-MM-DD' on the venue calendar
naiveLocalToUtc / naiveLocalFromUtc / naiveLocalToOffsetIso / todayBoundsInTimezone
venueWallClockToLocalDate / venueLocalDateToUtcIso // seed a time picker, then submit
isOvernightShift(start, end, tz)
```

`naiveLocalToUtc`, `naiveLocalFromUtc`, `naiveLocalToOffsetIso` and `todayBoundsInTimezone` give exactly the API's results. This was checked on 20,000 random inputs under three device timezones.

## Distance and duration

```ts
distanceUnitForShift({ currency: 'USD' }); // 'miles'
formatDistanceMeters(7886, 'miles');       // '4.9 mi'
formatShortDistanceMeters(200, 'ft');      // '660 ft'
formatHoursWorked(1.5);                    // '1 hr 30 min'
```
