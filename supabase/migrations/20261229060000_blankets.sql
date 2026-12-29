-- Baby blankets join the kinds of things that can be kept or wished for. Nothing already saved changes.
alter table public.items drop constraint items_type_check,
  add constraint items_type_check check (type in ('bodysuit','singlet','top','bottoms','dress','onesie',
    'sleepwear','sleep_bag','outerwear','swimwear','socks','shoes','hat','bib','mittens','accessory','blanket'));
alter table public.wishes drop constraint wishes_type_check,
  add constraint wishes_type_check check (type in ('bodysuit','singlet','top','bottoms','dress','onesie',
    'sleepwear','sleep_bag','outerwear','swimwear','socks','shoes','hat','bib','mittens','accessory','blanket'));
