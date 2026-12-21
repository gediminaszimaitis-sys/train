-- TR-1.7: exercise catalogue, step 1 of 2: the columns, the wider muscle list, and the catalogue facts of the owner's 62 exercises.
-- Nothing is deleted or renamed. The 62 keep their ids, their Lithuanian names, their Hevy names and their muscles; history,
-- routines and the Hevy import are not touched. A shared exercise now also has an English name (for the 62: the Hevy name).
--   source / source_id        the catalogue entry an exercise is the SAME as (same movement, equipment and load kind), else 'own'
--   info_from                 an exercise whose description and muscles this one only BORROWS ("aprašymas iš panašaus pratimo");
--                             it is filled in by step 2, because the target may be a new exercise
--   name_review               'machine' = the Lithuanian name is machine made and not yet read by the owner
--   category, level, movement the catalogue's own words; movement is a guess made from the name (used by alternatives)
--   train_exercise_muscles.needs_review  the source only says "shoulders"; the split into front/side/rear delt is a guess
-- Source: yuhonas/free-exercise-db at the commit in source_version (see data/train/katalogas/SOURCE.md). Images are not used.

alter table public.train_exercises
  add column name_en text check (name_en is null or btrim(name_en) <> ''),
  add column source text not null default 'own' check (source in ('own', 'free-exercise-db')),
  add column source_id text check (source_id is null or btrim(source_id) <> ''),
  add column source_license text,
  add column source_version text,
  add column name_review text not null default 'reviewed' check (name_review in ('machine', 'reviewed')),
  add column category text check (category in ('strength', 'stretching', 'plyometrics', 'powerlifting', 'cardio', 'olympic_weightlifting', 'strongman')),
  add column level text check (level in ('beginner', 'intermediate', 'expert')),
  add column movement text check (movement in ('squat', 'hinge', 'lunge', 'press', 'row', 'pulldown', 'curl', 'leg_curl', 'triceps_ext', 'leg_ext', 'fly', 'raise', 'core', 'calf', 'shrug', 'carry', 'jump', 'olympic', 'stretch', 'cardio', 'other')),
  add column info_from uuid references public.train_exercises (id),
  add constraint train_exercises_info_from_other check (info_from is null or info_from <> id),
  add constraint train_exercises_source_pair check ((source = 'own') = (source_id is null)),
  add constraint train_exercises_own_source check (user_id is null or source = 'own'); -- only shared exercises can be linked to the catalogue

-- A catalogue entry belongs to at most one exercise.
create unique index train_exercises_one_source on public.train_exercises (source, source_id) where source_id is not null;
create index train_exercises_info_from on public.train_exercises (info_from) where info_from is not null;

alter table public.train_exercise_muscles drop constraint train_exercise_muscles_muscle_check;
alter table public.train_exercise_muscles add constraint train_exercise_muscles_muscle_check check (muscle in (
  'abductors', 'abs', 'adductors', 'back', 'biceps', 'calves', 'chest', 'forearms', 'front_delt', 'glutes', 'hamstrings', 'hip_flexors', 'lower_back', 'neck', 'obliques', 'quads', 'rear_delt', 'side_delt', 'traps', 'triceps'));
alter table public.train_exercise_muscles add column needs_review boolean not null default false;

alter table public.train_exercise_aliases drop constraint train_exercise_aliases_source_check;
alter table public.train_exercise_aliases add constraint train_exercise_aliases_source_check check (source in ('hevy', 'manual', 'catalogue'));

-- The owner's 62: English name (the Hevy name), catalogue facts, and the link where the catalogue entry is the same exercise.
update public.train_exercises e set
  name_en = v.name_en,
  equipment = v.equipment,
  category = v.category,
  level = v.level,
  movement = v.movement,
  source = case when v.source_id is null then 'own' else 'free-exercise-db' end,
  source_id = v.source_id,
  source_license = case when v.source_id is null then null else 'Unlicense (data); images not used' end,
  source_version = case when v.source_id is null then null else 'a304abf2afcf2d2e89db658431f2a1ae52b5ebf1' end
from (values
  ('7336766f-913e-58c6-9fcc-f4937f60a3ac'::uuid, 'Bench Press (Barbell)', 'barbell', 'strength', 'beginner', 'press', 'Barbell_Bench_Press_-_Medium_Grip'),
  ('93eb6e7c-6628-57cc-bfd2-ccf5afc4e732'::uuid, 'Bench Press (Dumbbell)', 'dumbbell', 'strength', 'beginner', 'press', 'Dumbbell_Bench_Press'),
  ('4813fe69-4191-518d-a1cf-fd2a03b0e3f7'::uuid, 'Bent Over Row (Barbell)', 'barbell', 'strength', 'beginner', 'row', 'Bent_Over_Barbell_Row'),
  ('e7cf33f6-e902-531a-bc39-dd6a4e375d99'::uuid, 'Bicep Curl (Barbell)', 'barbell', 'strength', 'beginner', 'curl', 'Barbell_Curl'),
  ('29beba89-b9cc-59a0-97ca-3626e3a94c4b'::uuid, 'Bicep Curl (Cable)', 'cable', 'strength', 'beginner', 'curl', 'Standing_Biceps_Cable_Curl'),
  ('99161588-a848-5400-a962-35c63ed3ad9c'::uuid, 'Bicep Curl (Dumbbell)', 'dumbbell', 'strength', 'beginner', 'curl', 'Dumbbell_Bicep_Curl'),
  ('7b5e6d94-73d2-5962-b2cd-fc662501414e'::uuid, 'Cable Fly Crossovers', 'cable', 'strength', 'beginner', 'fly', 'Cable_Crossover'),
  ('c411cb05-ffb0-58ac-862a-f2108f3f51c7'::uuid, 'Cable Twist (Down to up)', 'cable', 'strength', null, 'core', null),
  ('40c7dade-51e2-5512-bafe-3eb4683c2fac'::uuid, 'Chest Dip (Assisted)', 'machine', 'strength', null, 'press', null),
  ('ac0bbb8c-d4d2-570e-abc5-f3c5795523e1'::uuid, 'Chest Fly (Band)', 'band', 'strength', null, 'fly', null),
  ('54100852-08f2-50ef-bf2b-cac6a2ef025b'::uuid, 'Chest Fly (Machine)', 'machine', 'strength', 'beginner', 'fly', 'Butterfly'),
  ('30ac3aab-8c9a-5442-be83-558db06c02cc'::uuid, 'Chest Press (Band)', 'band', 'strength', null, 'press', null),
  ('222706b4-aac0-50a4-b57a-278be5944503'::uuid, 'Chest Press (Machine)', 'machine', 'strength', 'beginner', 'press', 'Leverage_Chest_Press'),
  ('9c99fdbb-e2c7-5a1b-8309-75aab3d3a047'::uuid, 'Chest Supported Incline Row (Dumbbell)', 'dumbbell', 'strength', 'beginner', 'row', 'Dumbbell_Incline_Row'),
  ('f1fdeb20-c271-5717-b46b-ec089f513f70'::uuid, 'Crunch (Machine)', 'machine', 'strength', 'intermediate', 'core', 'Ab_Crunch_Machine'),
  ('52c4c426-119f-50a2-a3af-9d7f07009f3e'::uuid, 'Cycling', 'none', 'cardio', 'beginner', 'cardio', 'Bicycling'),
  ('9d8d92ce-0fb4-5235-80f7-b35a5847416d'::uuid, 'Dead Hang', 'bodyweight', 'strength', null, 'other', null),
  ('9905bb19-022e-5bbb-a29e-526087cb068f'::uuid, 'Deadlift High Pull', 'barbell', 'strength', null, 'hinge', null),
  ('3cb111d6-a973-524b-960b-a34886fa3e59'::uuid, 'Decline Crunch', 'bodyweight', 'strength', 'intermediate', 'core', 'Decline_Crunch'),
  ('41b93c15-1f0c-58c4-96ce-9f7150a24eca'::uuid, 'Dumbbell Row', 'dumbbell', 'strength', 'beginner', 'row', 'One-Arm_Dumbbell_Row'),
  ('ee658d1d-b44f-5845-8722-2ab74d2eca0f'::uuid, 'EZ Bar Biceps Curl', 'ez_bar', 'strength', 'beginner', 'curl', 'EZ-Bar_Curl'),
  ('1ae54a76-e790-5cbb-9af3-5361afb6d516'::uuid, 'Hammer Curl (Dumbbell)', 'dumbbell', 'strength', 'beginner', 'curl', 'Hammer_Curls'),
  ('31bac0f0-ed8b-5ae0-b915-3c20b25c7c38'::uuid, 'Hanging Leg Raise', 'bodyweight', 'strength', 'expert', 'core', 'Hanging_Leg_Raise'),
  ('5afa0105-2f78-555b-ab76-720df171fb00'::uuid, 'Incline Bench Press (Dumbbell)', 'dumbbell', 'strength', 'beginner', 'press', 'Incline_Dumbbell_Press'),
  ('73cb0b78-a5bf-5166-840a-87fa4a96a258'::uuid, 'JM Press (Barbell)', 'barbell', 'strength', 'beginner', 'triceps_ext', 'JM_Press'),
  ('6eeb7209-f2c1-55f8-94c1-c60812a91b82'::uuid, 'Knee Raise Parallel Bars', 'bodyweight', 'strength', 'beginner', 'core', 'Knee_Hip_Raise_On_Parallel_Bars'),
  ('12e352b0-e2e5-52bc-aa5f-960c7d6f87d8'::uuid, 'Lat Pulldown (Cable)', 'cable', 'strength', null, 'pulldown', null),
  ('5487f3dc-eeb1-5ba2-86e6-342890c439c8'::uuid, 'Lateral Raise (Dumbbell)', 'dumbbell', 'strength', 'beginner', 'raise', 'Side_Lateral_Raise'),
  ('54a21ec0-f417-54e9-ab1e-ae4f9186ff3e'::uuid, 'Leg Extension (Machine)', 'machine', 'strength', 'beginner', 'leg_ext', 'Leg_Extensions'),
  ('0ad4341b-683a-5178-80a4-7aa16006f3a4'::uuid, 'Leg Press (Machine)', 'machine', 'strength', 'beginner', 'squat', 'Leg_Press'),
  ('593dc8f3-6a70-56f5-8d92-2c23194db6c4'::uuid, 'Leg Press Horizontal (Machine)', 'machine', 'strength', null, 'squat', null),
  ('221ed197-ad0d-5d15-9e59-d585e508f522'::uuid, 'Leg Raise Parallel Bars', 'bodyweight', 'strength', null, 'core', null),
  ('b7a34126-dafb-5d22-95c8-565c4e4f9a93'::uuid, 'Low Cable Fly Crossovers', 'cable', 'strength', 'beginner', 'fly', 'Low_Cable_Crossover'),
  ('5db8b78d-e428-568b-b8e6-1337c2818fb8'::uuid, 'Lunge (Dumbbell)', 'dumbbell', 'strength', 'beginner', 'lunge', 'Dumbbell_Lunges'),
  ('dca72fa7-4c25-5601-97a4-90c75b903e78'::uuid, 'Overhead Press (Barbell)', 'barbell', 'strength', 'beginner', 'press', 'Standing_Military_Press'),
  ('64363fdd-7b07-564d-b511-7176b269c634'::uuid, 'Overhead Triceps Extension (Cable)', 'cable', 'strength', 'beginner', 'triceps_ext', 'Cable_Rope_Overhead_Triceps_Extension'),
  ('d11a0025-7155-5bbe-ae6d-62d992443a99'::uuid, 'Plank', 'bodyweight', 'strength', 'beginner', 'core', 'Plank'),
  ('180ad861-eed1-55c7-9df0-93e09448320b'::uuid, 'Preacher Curl (Barbell)', 'barbell', 'strength', 'beginner', 'curl', 'Preacher_Curl'),
  ('79be3292-676f-5e11-afde-18125f005fd4'::uuid, 'Pull Up (Assisted)', 'machine', 'strength', null, 'other', null),
  ('7de461b4-97d1-54e6-9c4e-db799492d374'::uuid, 'Push Up', 'bodyweight', 'strength', 'beginner', 'other', 'Pushups'),
  ('b8e57e18-013b-582c-8e46-f021e50fa386'::uuid, 'Rear Delt Reverse Fly (Machine)', 'machine', 'strength', 'beginner', 'fly', 'Reverse_Machine_Flyes'),
  ('62e455c8-0868-58fe-9dc7-1bf264c34d19'::uuid, 'Romanian Deadlift (Dumbbell)', 'dumbbell', 'strength', null, 'hinge', null),
  ('d766098b-7ab1-50eb-8bc5-5344e3aea702'::uuid, 'Rope Straight Arm Pulldown', 'cable', 'strength', 'beginner', 'pulldown', 'Rope_Straight-Arm_Pulldown'),
  ('4f565d22-81b7-54d8-af14-c6393bafd0f6'::uuid, 'Running', 'none', 'cardio', null, 'cardio', null),
  ('b73eda6e-075b-5cdf-b1f2-537c4029f964'::uuid, 'Seated Cable Row - Bar Grip', 'cable', 'strength', null, 'row', null),
  ('ebf6cce9-838c-5a07-8c2d-dc52bb7e5bbb'::uuid, 'Seated Cable Row - V Grip (Cable)', 'cable', 'strength', 'beginner', 'row', 'Seated_Cable_Rows'),
  ('d8685535-4b19-5850-8f2e-6f82c0d53bff'::uuid, 'Seated Calf Raise', 'machine', 'strength', 'beginner', 'calf', 'Seated_Calf_Raise'),
  ('7091c56f-4765-52c6-99b0-6d960ba91b08'::uuid, 'Seated Incline Curl (Dumbbell)', 'dumbbell', 'strength', 'beginner', 'curl', 'Incline_Dumbbell_Curl'),
  ('df5c1fc4-a13d-536f-b9fe-28d9c6083eb1'::uuid, 'Seated Leg Curl (Machine)', 'machine', 'strength', 'beginner', 'leg_curl', 'Seated_Leg_Curl'),
  ('12661547-75e7-5110-a5d5-242af3eedd34'::uuid, 'Shoulder Press (Dumbbell)', 'dumbbell', 'strength', 'intermediate', 'press', 'Dumbbell_Shoulder_Press'),
  ('bacea595-36fb-52d0-aea0-44d268f7cafd'::uuid, 'Shoulder Press (Machine Plates)', 'machine', 'strength', 'beginner', 'press', 'Machine_Shoulder_Military_Press'),
  ('bf0d5f3f-f582-5f2d-b444-cf31c0bdce3b'::uuid, 'Shrug (Smith Machine)', 'machine', 'strength', null, 'shrug', null),
  ('a690bdf4-87a7-5c56-8789-1f5b92b697a7'::uuid, 'Single Arm Tricep Extension (Dumbbell)', 'dumbbell', 'strength', 'intermediate', 'triceps_ext', 'Dumbbell_One-Arm_Triceps_Extension'),
  ('b60ed138-a5cd-5793-a8de-a21df4d3f83f'::uuid, 'Skullcrusher (Barbell)', 'barbell', 'strength', null, 'triceps_ext', null),
  ('f7045801-772f-51d4-9c92-3da4c42e6633'::uuid, 'Sprints', 'none', 'cardio', 'intermediate', 'cardio', 'Sprints'),
  ('838d7545-13ec-5e39-9f10-8e4521e2cc84'::uuid, 'Squat (Barbell)', 'barbell', 'strength', 'beginner', 'squat', 'Barbell_Squat'),
  ('4d17f530-89ea-5bb1-a924-e3fc261cb6f3'::uuid, 'Triceps Dip', 'bodyweight', 'strength', 'beginner', 'triceps_ext', 'Dips_-_Triceps_Version'),
  ('de5f1887-19dc-5445-a134-5de0565a8de1'::uuid, 'Triceps Pushdown', 'cable', 'strength', 'beginner', 'triceps_ext', 'Triceps_Pushdown'),
  ('59488480-d900-561b-8121-ec32cb33d235'::uuid, 'Triceps Rope Pushdown', 'cable', 'strength', 'beginner', 'triceps_ext', 'Triceps_Pushdown_-_Rope_Attachment'),
  ('6b8caf4e-13df-583f-a28f-c602abdb09a4'::uuid, 'Upright Row (Barbell)', 'barbell', 'strength', 'beginner', 'row', 'Upright_Barbell_Row'),
  ('bfe9df55-2502-5980-bfcd-9ecb134be828'::uuid, 'Walking', 'none', 'cardio', null, 'cardio', null),
  ('f91e972b-897d-5443-a74b-0ddd103061a6'::uuid, 'Wide-Elbow Triceps Press (Dumbbell)', 'dumbbell', 'strength', null, 'triceps_ext', null)
) as v (id, name_en, equipment, category, level, movement, source_id)
where e.id = v.id and e.user_id is null;

-- Every shared exercise has an English name, and no two have the same.
alter table public.train_exercises add constraint train_exercises_shared_name_en check (user_id is not null or name_en is not null);
create unique index train_exercises_shared_name_en_unique on public.train_exercises (lower(name_en)) where user_id is null;

-- The catalogue's own name of an exercise, when it differs from the Hevy name (search finds it; the Hevy import does not use it).
insert into public.train_exercise_aliases (id, user_id, source, external_name, exercise_id) values
  ('beae0a02-5490-5d9e-8a14-a3dc741653c3', null, 'catalogue', 'Barbell Bench Press - Medium Grip', '7336766f-913e-58c6-9fcc-f4937f60a3ac'),
  ('97eab913-c48b-530c-974a-96aaeb1f1ced', null, 'catalogue', 'Dumbbell Bench Press', '93eb6e7c-6628-57cc-bfd2-ccf5afc4e732'),
  ('0fc7e638-342e-5f0a-98d1-08f4f17ca66a', null, 'catalogue', 'Bent Over Barbell Row', '4813fe69-4191-518d-a1cf-fd2a03b0e3f7'),
  ('904c6a22-6444-5963-a1a2-3f7762caa435', null, 'catalogue', 'Barbell Curl', 'e7cf33f6-e902-531a-bc39-dd6a4e375d99'),
  ('5437de52-c553-55b6-ba59-e29e5b392812', null, 'catalogue', 'Standing Biceps Cable Curl', '29beba89-b9cc-59a0-97ca-3626e3a94c4b'),
  ('05e071f2-1200-5e10-8b4f-105c3988464a', null, 'catalogue', 'Dumbbell Bicep Curl', '99161588-a848-5400-a962-35c63ed3ad9c'),
  ('ea85eba1-8ce1-56e6-aa17-2cff03b04b2f', null, 'catalogue', 'Cable Crossover', '7b5e6d94-73d2-5962-b2cd-fc662501414e'),
  ('cb1b9091-d397-5967-aaf4-905580eb7d91', null, 'catalogue', 'Butterfly', '54100852-08f2-50ef-bf2b-cac6a2ef025b'),
  ('5f2a6cd4-1e68-58dc-a041-da8132ad9e44', null, 'catalogue', 'Leverage Chest Press', '222706b4-aac0-50a4-b57a-278be5944503'),
  ('acfd30ce-6756-5355-aa15-bd061ea42cca', null, 'catalogue', 'Dumbbell Incline Row', '9c99fdbb-e2c7-5a1b-8309-75aab3d3a047'),
  ('6b4a7359-88d1-5838-9e53-020e72c72468', null, 'catalogue', 'Ab Crunch Machine', 'f1fdeb20-c271-5717-b46b-ec089f513f70'),
  ('7b352633-7cf3-5901-98b2-61d61c8e4206', null, 'catalogue', 'Bicycling', '52c4c426-119f-50a2-a3af-9d7f07009f3e'),
  ('90405756-ba15-5851-b993-22a98d6723a6', null, 'catalogue', 'One-Arm Dumbbell Row', '41b93c15-1f0c-58c4-96ce-9f7150a24eca'),
  ('59666a52-6c08-5510-8ebf-baec03d9fc4b', null, 'catalogue', 'EZ-Bar Curl', 'ee658d1d-b44f-5845-8722-2ab74d2eca0f'),
  ('c17187ef-ff20-511b-b134-2e4f4950137a', null, 'catalogue', 'Hammer Curls', '1ae54a76-e790-5cbb-9af3-5361afb6d516'),
  ('c81fe318-e1c5-59df-a82b-565660f71791', null, 'catalogue', 'Incline Dumbbell Press', '5afa0105-2f78-555b-ab76-720df171fb00'),
  ('8d6a0c15-e4ae-55d7-a8f4-0a6c1f9f708b', null, 'catalogue', 'JM Press', '73cb0b78-a5bf-5166-840a-87fa4a96a258'),
  ('520eaade-8679-5299-9901-a47cfc0be49c', null, 'catalogue', 'Knee/Hip Raise On Parallel Bars', '6eeb7209-f2c1-55f8-94c1-c60812a91b82'),
  ('5ea805ae-15f3-5efb-961b-4dd633b991a0', null, 'catalogue', 'Side Lateral Raise', '5487f3dc-eeb1-5ba2-86e6-342890c439c8'),
  ('6727d7bc-4f27-59c5-85cd-f9dc5ca1566c', null, 'catalogue', 'Leg Extensions', '54a21ec0-f417-54e9-ab1e-ae4f9186ff3e'),
  ('d06ebd7d-fe6c-5678-8811-a633e0ba0874', null, 'catalogue', 'Leg Press', '0ad4341b-683a-5178-80a4-7aa16006f3a4'),
  ('31ea2d9d-6397-57dd-8145-48939f39de5a', null, 'catalogue', 'Low Cable Crossover', 'b7a34126-dafb-5d22-95c8-565c4e4f9a93'),
  ('8d119987-0291-52d8-8a0f-e4c51f602260', null, 'catalogue', 'Dumbbell Lunges', '5db8b78d-e428-568b-b8e6-1337c2818fb8'),
  ('32194dc6-4aee-5bcb-805e-9b0182599607', null, 'catalogue', 'Standing Military Press', 'dca72fa7-4c25-5601-97a4-90c75b903e78'),
  ('2cfb6d75-93fd-5426-b747-be45361075e4', null, 'catalogue', 'Cable Rope Overhead Triceps Extension', '64363fdd-7b07-564d-b511-7176b269c634'),
  ('4c795f35-580c-537e-9543-1f804cc13b81', null, 'catalogue', 'Preacher Curl', '180ad861-eed1-55c7-9df0-93e09448320b'),
  ('8b116ec6-6f40-5681-9402-ebbfe57dd858', null, 'catalogue', 'Pushups', '7de461b4-97d1-54e6-9c4e-db799492d374'),
  ('ded55b17-58c7-55c5-b50d-7ec0b0ed0324', null, 'catalogue', 'Reverse Machine Flyes', 'b8e57e18-013b-582c-8e46-f021e50fa386'),
  ('6ca8f8b2-fc94-58db-b6b0-080ee70965b8', null, 'catalogue', 'Rope Straight-Arm Pulldown', 'd766098b-7ab1-50eb-8bc5-5344e3aea702'),
  ('44dfa27b-43f2-509e-be4f-0bdb56d04884', null, 'catalogue', 'Seated Cable Rows', 'ebf6cce9-838c-5a07-8c2d-dc52bb7e5bbb'),
  ('34e1d4f6-fc25-5621-a469-0125d9261382', null, 'catalogue', 'Incline Dumbbell Curl', '7091c56f-4765-52c6-99b0-6d960ba91b08'),
  ('4993a378-82be-57c1-986f-e346b815bcdd', null, 'catalogue', 'Seated Leg Curl', 'df5c1fc4-a13d-536f-b9fe-28d9c6083eb1'),
  ('ef109bc3-68cf-5c96-a7a8-d37cac35cdfd', null, 'catalogue', 'Dumbbell Shoulder Press', '12661547-75e7-5110-a5d5-242af3eedd34'),
  ('9fada1ec-d687-51dc-ad06-7e7604ba1647', null, 'catalogue', 'Machine Shoulder (Military) Press', 'bacea595-36fb-52d0-aea0-44d268f7cafd'),
  ('b2ab94c4-2a4b-585c-9b5c-390d8da63283', null, 'catalogue', 'Dumbbell One-Arm Triceps Extension', 'a690bdf4-87a7-5c56-8789-1f5b92b697a7'),
  ('a3ec33ab-dc36-503a-843c-bd46c9592ed3', null, 'catalogue', 'Barbell Squat', '838d7545-13ec-5e39-9f10-8e4521e2cc84'),
  ('02ebaaef-cd83-54db-8f7a-96528ec93cd5', null, 'catalogue', 'Dips - Triceps Version', '4d17f530-89ea-5bb1-a924-e3fc261cb6f3'),
  ('59c09443-706c-5b0a-b992-91f34fd5cd62', null, 'catalogue', 'Triceps Pushdown - Rope Attachment', '59488480-d900-561b-8121-ec32cb33d235'),
  ('f61b36d2-f208-5938-9f52-f162347ddbc4', null, 'catalogue', 'Upright Barbell Row', '6b8caf4e-13df-583f-a28f-c602abdb09a4');
