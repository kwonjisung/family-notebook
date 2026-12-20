-- 갈만한 곳 세부 종류 (dev 031). 놀거리·여행지 아래 과학관·전망·탈것 등
alter table places add column if not exists kind text;

-- 저장된 장소 채우기 (2026-12-20 기준 7곳)
update places set kind = '실내 놀이·스포츠' where kind is null and name like '고고랜드%';
update places set kind = '과학관' where kind is null and name like '%과학관%';
update places set kind = '미술관·박물관' where kind is null and (name like '%미술관%' or name like '%박물관%');
update places set kind = '전망·탈것' where kind is null and (name like '%케이블카%' or name like '%블루라인파크%' or name like '%스카이%');
update places set kind = '공원·산책' where kind is null and name like '%공원%';
