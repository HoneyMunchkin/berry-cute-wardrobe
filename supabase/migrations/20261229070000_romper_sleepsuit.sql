-- "Onesie" means different things to different shops, so the app now offers romper and sleepsuit instead.
-- Nothing already saved changes: onesie stays allowed for older items and backups, and the app sorts those itself.
alter table public.items drop constraint items_type_check,
  add constraint items_type_check check (type in ('bodysuit','romper','sleepsuit','singlet','top','bottoms','dress','onesie',
    'sleepwear','sleep_bag','outerwear','swimwear','socks','shoes','hat','bib','mittens','accessory','blanket',
    'pram','car_seat','carrier','cot','chair','feeding','bathing','safety','toy','book','other'));
