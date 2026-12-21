# TR-1.7 Savininko 62 pratimų susiejimas su katalogu

Sugeneruota `scripts/make-catalogue-sql.mjs` iš `data/train/katalogas/susiejimas.json`; ranka nekeisti. Šaltinis: yuhonas/free-exercise-db, commit `a304abf2afcf`.

## Taisyklė

Savininko pratimas ir šaltinio pratimas yra **tas pats** tik kai sutampa visi trys: **judesys**, **įranga** (štanga, EZ štanga, hantelis, treniruoklis, lynas, guma, kūno svoris, pagalba) ir **krūvio rūšis**. Tik tada šaltinio pratimas atskirai neimportuojamas, o mūsų pratimas gauna nuorodą `source_id`. Šaltinio ID gali priklausyti tik vienam mūsų pratimui.

Kitu atveju (pvz. rumuniška trauka su hanteliais ↔ su štanga, prisitraukimai treniruokliu ↔ su guma) šaltinio pratimas importuojamas **kaip atskiras pratimas**, o mūsų pratimas jo aprašymą ir raumenis tik pasiskolina (`info_from`) ir bus pažymėtas „aprašymas iš panašaus pratimo“. Savininko pratimų pavadinimai, raumenys, ID ir Hevy pavadinimai nekeičiami.

Santrauka: tas pats – **45**, pasiskolina – **11**, be atitikmens – **6**.

| Hevy pavadinimas | Lietuviškas pavadinimas | Įranga / krūvis | Sprendimas | Šaltinio pratimas (įranga) | Pastaba |
| --- | --- | --- | --- | --- | --- |
| Bench Press (Barbell) | Štangos spaudimas gulint | barbell / external | tas pats | Barbell Bench Press - Medium Grip (barbell) |  |
| Bench Press (Dumbbell) | Hantelių spaudimas gulint | dumbbell / per_hand | tas pats | Dumbbell Bench Press (dumbbell) |  |
| Bent Over Row (Barbell) | Štangos trauka pasilenkus | barbell / external | tas pats | Bent Over Barbell Row (barbell) |  |
| Bicep Curl (Barbell) | Bicepso lenkimas su štanga | barbell / external | tas pats | Barbell Curl (barbell) |  |
| Bicep Curl (Cable) | Bicepso lenkimas su lynu | cable / external | tas pats | Standing Biceps Cable Curl (cable) |  |
| Bicep Curl (Dumbbell) | Bicepso lenkimas su hanteliais | dumbbell / per_hand | tas pats | Dumbbell Bicep Curl (dumbbell) |  |
| Cable Fly Crossovers | Rankų suvedimas su lynais | cable / external | tas pats | Cable Crossover (cable) |  |
| Cable Twist (Down to up) | Liemens sukimas su lynu iš apačios | cable / external | be atitikmens | – |  |
| Chest Dip (Assisted) | Atsispaudimai lygiagretėse su pagalba (krūtinei) | machine / assisted | pasiskolina | Dips - Chest Version (other) | Su pagalba ≠ be pagalbos (krūvio rūšis kita) |
| Chest Fly (Band) | Rankų suvedimas su guma | band / external | be atitikmens | – |  |
| Chest Fly (Machine) | Rankų suvedimas treniruokliu | machine / external | tas pats | Butterfly (machine) |  |
| Chest Press (Band) | Krūtinės spaudimas su guma | band / external | be atitikmens | – |  |
| Chest Press (Machine) | Krūtinės spaudimas treniruokliu | machine / external | tas pats | Leverage Chest Press (machine) |  |
| Chest Supported Incline Row (Dumbbell) | Hantelių trauka atsirėmus į suolą | dumbbell / per_hand | tas pats | Dumbbell Incline Row (dumbbell) |  |
| Crunch (Machine) | Pilvo lenkimas treniruokliu | machine / external | tas pats | Ab Crunch Machine (machine) |  |
| Cycling | Dviratis | none / none | tas pats | Bicycling (other, kardio) |  |
| Dead Hang | Kabėjimas ant skersinio | bodyweight / bodyweight | be atitikmens | – |  |
| Deadlift High Pull | Mirties trauka su aukštu traukimu | barbell / external | be atitikmens | – |  |
| Decline Crunch | Pilvo lenkimas ant nuožulnaus suolo | bodyweight / bodyweight | tas pats | Decline Crunch (bodyweight) |  |
| Dumbbell Row | Hantelio trauka viena ranka | dumbbell / per_hand | tas pats | One-Arm Dumbbell Row (dumbbell) |  |
| EZ Bar Biceps Curl | Bicepso lenkimas su EZ štanga | barbell / external | tas pats | EZ-Bar Curl (ez_bar) |  |
| Hammer Curl (Dumbbell) | Plaktuko lenkimas su hanteliais | dumbbell / per_hand | tas pats | Hammer Curls (dumbbell) |  |
| Hanging Leg Raise | Kojų kėlimas kabant | bodyweight / bodyweight | tas pats | Hanging Leg Raise (bodyweight) |  |
| Incline Bench Press (Dumbbell) | Hantelių spaudimas ant nuožulnaus suolo | dumbbell / per_hand | tas pats | Incline Dumbbell Press (dumbbell) |  |
| JM Press (Barbell) | JM spaudimas su štanga | barbell / external | tas pats | JM Press (barbell) |  |
| Knee Raise Parallel Bars | Kelių kėlimas lygiagretėse | bodyweight / bodyweight | tas pats | Knee/Hip Raise On Parallel Bars (other) |  |
| Lat Pulldown (Cable) | Viršutinio bloko trauka žemyn | cable / external | pasiskolina | Wide-Grip Lat Pulldown (cable) | Šaltinyje platus griebimas, pas mus – bendras |
| Lateral Raise (Dumbbell) | Hantelių kėlimas į šonus | dumbbell / per_hand | tas pats | Side Lateral Raise (dumbbell) |  |
| Leg Extension (Machine) | Kojų tiesimas treniruokliu | machine / external | tas pats | Leg Extensions (machine) |  |
| Leg Press (Machine) | Kojų spaudimas treniruokliu | machine / external | tas pats | Leg Press (machine) |  |
| Leg Press Horizontal (Machine) | Horizontalus kojų spaudimas | machine / external | pasiskolina | Leg Press (machine) | Kitas treniruoklis (horizontalus), tas pats šaltinio apibūdinimas kaip Leg Press. Aprašymas bus iš savininko pratimo „Leg Press (Machine)“ |
| Leg Raise Parallel Bars | Kojų kėlimas lygiagretėse | bodyweight / bodyweight | pasiskolina | Knee/Hip Raise On Parallel Bars (other) | Kojų kėlimas, o šaltinio pratimas – kelių/klubų kėlimas (tas pats ID priklauso Knee Raise Parallel Bars). Aprašymas bus iš savininko pratimo „Knee Raise Parallel Bars“ |
| Low Cable Fly Crossovers | Rankų suvedimas su lynais iš apačios | cable / external | tas pats | Low Cable Crossover (cable) |  |
| Lunge (Dumbbell) | Įtūpstai su hanteliais | dumbbell / per_hand | tas pats | Dumbbell Lunges (dumbbell) |  |
| Overhead Press (Barbell) | Štangos spaudimas virš galvos | barbell / external | tas pats | Standing Military Press (barbell) |  |
| Overhead Triceps Extension (Cable) | Tricepso tiesimas virš galvos su lynu | cable / external | tas pats | Cable Rope Overhead Triceps Extension (cable) |  |
| Plank | Lenta | bodyweight / bodyweight | tas pats | Plank (bodyweight) |  |
| Preacher Curl (Barbell) | Bicepso lenkimas ant Skoto suolo | barbell / external | tas pats | Preacher Curl (barbell) | Šaltinio laukas „barbell“, tekstas mini EZ štangą – patikrinti |
| Pull Up (Assisted) | Prisitraukimai su pagalba | machine / assisted | pasiskolina | Band Assisted Pull-Up (other) | Šaltinyje pagalba guma, pas mus – treniruoklis |
| Push Up | Atsispaudimai | bodyweight / bodyweight | tas pats | Pushups (bodyweight) |  |
| Rear Delt Reverse Fly (Machine) | Galinių deltinių skėtimas treniruokliu | machine / external | tas pats | Reverse Machine Flyes (machine) |  |
| Romanian Deadlift (Dumbbell) | Rumuniška trauka su hanteliais | dumbbell / per_hand | pasiskolina | Romanian Deadlift (barbell) | Šaltinyje štanga, pas mus hanteliai |
| Rope Straight Arm Pulldown | Trauka žemyn tiesiomis rankomis su virve | cable / external | tas pats | Rope Straight-Arm Pulldown (cable) |  |
| Running | Bėgimas | none / none | pasiskolina | Running, Outdoor (bodyweight, kardio) | Šaltinyje bėgimas lauke; pas mus bendras „Bėgimas“ |
| Seated Cable Row - Bar Grip | Horizontali bloko trauka plačia rankena | cable / external | pasiskolina | Seated Cable Rows (cable) | Šaltinis aprašo V rankeną (jis priklauso V Grip pratimui); pas mus – tiesi rankena. Aprašymas bus iš savininko pratimo „Seated Cable Row - V Grip (Cable)“ |
| Seated Cable Row - V Grip (Cable) | Horizontali bloko trauka V rankena | cable / external | tas pats | Seated Cable Rows (cable) |  |
| Seated Calf Raise | Blauzdų kėlimas sėdint | machine / external | tas pats | Seated Calf Raise (machine) |  |
| Seated Incline Curl (Dumbbell) | Bicepso lenkimas ant nuožulnaus suolo | dumbbell / per_hand | tas pats | Incline Dumbbell Curl (dumbbell) |  |
| Seated Leg Curl (Machine) | Kojų lenkimas sėdint | machine / external | tas pats | Seated Leg Curl (machine) |  |
| Shoulder Press (Dumbbell) | Hantelių spaudimas virš galvos | dumbbell / per_hand | tas pats | Dumbbell Shoulder Press (dumbbell) |  |
| Shoulder Press (Machine Plates) | Pečių spaudimas diskiniu treniruokliu | machine / external | tas pats | Machine Shoulder (Military) Press (machine) |  |
| Shrug (Smith Machine) | Pečių gūžčiojimas Smito treniruokliu | machine / external | pasiskolina | Smith Machine Behind the Back Shrug (machine) | Šaltinyje štanga už nugaros Smito treniruokliu, pas mus – priekyje |
| Single Arm Tricep Extension (Dumbbell) | Tricepso tiesimas viena ranka su hanteliu | dumbbell / per_hand | tas pats | Dumbbell One-Arm Triceps Extension (dumbbell) |  |
| Skullcrusher (Barbell) | Prancūziškas spaudimas su štanga | barbell / external | pasiskolina | EZ-Bar Skullcrusher (ez_bar) | Šaltinyje EZ štanga, pas mus tiesi štanga |
| Sprints | Greitėjimai | none / none | tas pats | Sprints (bodyweight, kardio) |  |
| Squat (Barbell) | Pritūpimai su štanga | barbell / external | tas pats | Barbell Squat (barbell) |  |
| Triceps Dip | Atsispaudimai lygiagretėse (tricepsui) | bodyweight / bodyweight | tas pats | Dips - Triceps Version (bodyweight) |  |
| Triceps Pushdown | Tricepso tiesimas žemyn | cable / external | tas pats | Triceps Pushdown (cable) |  |
| Triceps Rope Pushdown | Tricepso tiesimas žemyn su virve | cable / external | tas pats | Triceps Pushdown - Rope Attachment (cable) |  |
| Upright Row (Barbell) | Štangos trauka prie smakro | barbell / external | tas pats | Upright Barbell Row (barbell) |  |
| Walking | Ėjimas | none / none | pasiskolina | Walking, Outdoor (bodyweight, kardio) | Šaltinyje ėjimas lauke; pas mus bendras „Ėjimas“ |
| Wide-Elbow Triceps Press (Dumbbell) | Tricepso spaudimas plačiomis alkūnėmis | dumbbell / per_hand | be atitikmens | – |  |

Dėmesio: **Preacher Curl (Barbell)** laikomas tuo pačiu, nes šaltinio laukas „įranga“ yra `barbell`, nors aprašymo tekste minima EZ štanga. Jei savininkas jį atlieka tiesia štanga, tai tas pats; jei EZ – pasakyti, ir jis taps „pasiskolina“.
