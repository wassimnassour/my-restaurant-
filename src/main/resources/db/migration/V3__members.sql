create table members(id uuid primary key default gen_random_uuid(),code text unique not null, phone text unique,name text);
create table points(seq bigserial primary key,member uuid not null references members, ticket uuid references orders deferrable initially deferred,actor text references staff,at timestamptz default now(),kind text,delta bigint,reason text,unique(ticket,kind));
create index member_history on points(member,seq);
update shop set data=data||'{"rate":1,"threshold":200,"discount":1000,"minimum":3000}';
