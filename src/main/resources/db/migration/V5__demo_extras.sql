-- Upgrade only previously seeded demo stores. Keep owner prices, recipes, ordering
-- and any modifier group that no longer matches the original demo exactly.
with upgraded as (
  select s.id, jsonb_agg(
    case
      when item->>'id' in ('taco', 'burger')
        and item->'groups' = '[{
          "name":"Suppléments", "min":0, "max":1,
          "choices":[{"name":"Fromage","price":300,"recipe":{"cheese":1},"stations":["Comptoir"]}]
        }]'::jsonb
      then jsonb_set(
        jsonb_set(item, '{groups,0,max}', '3'),
        '{groups,0,choices}',
        (item #> '{groups,0,choices}') || '[
          {"name":"Extra sauce","price":200,"recipe":{"sauce":20},"stations":["Comptoir"]},
          {"name":"Extra frites","price":400,"recipe":{"fries":80},"stations":["Chaud"]}
        ]'::jsonb
      )
      else item
    end order by seq_num
  ) as menu
  from shop s
  cross join lateral jsonb_array_elements(s.data->'menu') with ordinality as variants(item, seq_num)
  where '${snakDemo}'::boolean
    and exists (
      select 1 from points p join members m on m.id = p.member
      where p.kind = 'ADJUST' and p.delta = 200 and p.reason = 'Démo'
        and p.actor = 'patron' and m.code = 'S200'
    )
    and exists (select 1 from stock where id = 'fries' and unit = 'g')
    and exists (select 1 from stock where id = 'sauce' and unit = 'ml')
  group by s.id
)
update shop s
set data = s.data || jsonb_build_object(
  'menu', u.menu,
  'version', (s.data->>'version')::int + 1
)
from upgraded u
where s.id = u.id and s.data->'menu' is distinct from u.menu;
