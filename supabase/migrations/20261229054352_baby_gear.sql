-- Prams, toys and other baby things join the clothes. Nothing already saved changes.
alter table public.items drop constraint items_type_check,
  add constraint items_type_check check (type in ('bodysuit','singlet','top','bottoms','dress','onesie',
    'sleepwear','sleep_bag','outerwear','swimwear','socks','shoes','hat','bib','mittens','accessory','blanket',
    'pram','car_seat','carrier','cot','chair','feeding','bathing','safety','toy','book','other'));
