# Vygeneruje js/basefoods.js z USDA FoodData Central SR Legacy (CC0).
# Prevody na EÚ označovanie (nariadenie 1169/2011):
#   sacharidy (EÚ, bez vlákniny) = USDA "Carbohydrate, by difference" − "Fiber, total dietary"
#   soľ = sodík (mg) / 1000 × 2,5
import csv, json, sys
D = 'FoodData_Central_sr_legacy_food_csv_2018-04/'
SEL = [  # (fdc_id, slovenský názov, kategória, očakávaný začiatok popisu USDA)
 ('170026','Zemiaky surové (so šupkou)','Zelenina','Potatoes, flesh and skin, raw'),
 ('170440','Zemiaky varené (bez šupky, bez soli)','Zelenina','Potatoes, boiled, cooked without skin, flesh, without salt'),
 ('168482','Batáty surové','Zelenina','Sweet potato, raw'),
 ('170393','Mrkva surová','Zelenina','Carrots, raw'),
 ('170457','Paradajky','Zelenina','Tomatoes, red, ripe, raw'),
 ('168409','Uhorka so šupkou','Zelenina','Cucumber, with peel, raw'),
 ('170108','Paprika červená','Zelenina','Peppers, sweet, red, raw'),
 ('170427','Paprika zelená','Zelenina','Peppers, sweet, green, raw'),
 ('170000','Cibuľa','Zelenina','Onions, raw'),
 ('169230','Cesnak','Zelenina','Garlic, raw'),
 ('170379','Brokolica','Zelenina','Broccoli, raw'),
 ('169986','Karfiol','Zelenina','Cauliflower, raw'),
 ('169975','Kapusta hlávková','Zelenina','Cabbage, raw'),
 ('168462','Špenát','Zelenina','Spinach, raw'),
 ('169248','Šalát ľadový','Zelenina','Lettuce, iceberg'),
 ('169247','Šalát rímsky','Zelenina','Lettuce, cos or romaine, raw'),
 ('169387','Rukola','Zelenina','Arugula, raw'),
 ('169291','Cuketa so šupkou','Zelenina','Squash, summer, zucchini, includes skin, raw'),
 ('169251','Šampiňóny','Zelenina','Mushrooms, white, raw'),
 ('169961','Fazuľka zelená','Zelenina','Beans, snap, green, raw'),
 ('170419','Hrášok zelený','Zelenina','Peas, green, raw'),
 ('169998','Kukurica sladká','Zelenina','Corn, sweet, yellow, raw'),
 ('169145','Cvikla','Zelenina','Beets, raw'),
 ('169988','Zeler stopkový','Zelenina','Celery, raw'),
 ('169276','Reďkovka','Zelenina','Radishes, raw'),
 ('168424','Kaleráb','Zelenina','Kohlrabi, raw'),
 ('169228','Baklažán','Zelenina','Eggplant, raw'),
 ('168448','Tekvica','Zelenina','Pumpkin, raw'),
 ('169246','Pór','Zelenina','Leeks, (bulb and lower leaf-portion), raw'),
 ('168389','Špargľa','Zelenina','Asparagus, raw'),
 ('170383','Ružičkový kel','Zelenina','Brussels sprouts, raw'),
 ('170416','Petržlenová vňať','Zelenina','Parsley, fresh'),
 ('172233','Kôpor','Zelenina','Dill weed, fresh'),
 ('171705','Avokádo','Ovocie','Avocados, raw'),
 ('171688','Jablko so šupkou','Ovocie','Apples, raw, with skin'),
 ('173944','Banán','Ovocie','Bananas, raw'),
 ('169097','Pomaranč','Ovocie','Oranges, raw, all commercial'),
 ('169118','Hruška','Ovocie','Pears, raw'),
 ('167762','Jahody','Ovocie','Strawberries, raw'),
 ('171711','Čučoriedky','Ovocie','Blueberries, raw'),
 ('167755','Maliny','Ovocie','Raspberries, raw'),
 ('174683','Hrozno','Ovocie','Grapes, red or green'),
 ('168153','Kiwi','Ovocie','Kiwifruit, green, raw'),
 ('167746','Citrón bez šupky','Ovocie','Lemons, raw, without peel'),
 ('169949','Slivky','Ovocie','Plums, raw'),
 ('169928','Broskyňa','Ovocie','Peaches, yellow, raw'),
 ('171697','Marhule','Ovocie','Apricots, raw'),
 ('171719','Čerešne','Ovocie','Cherries, sweet, raw'),
 ('167765','Melón vodový','Ovocie','Watermelon, raw'),
 ('169124','Ananás','Ovocie','Pineapple, raw'),
 ('169910','Mango','Ovocie','Mangos, raw'),
 ('171287','Vajce celé surové','Vajcia a mliečne','Egg, whole, raw, fresh'),
 ('173424','Vajce natvrdo','Vajcia a mliečne','Egg, whole, cooked, hard-boiled'),
 ('171265','Mlieko plnotučné 3,25 %','Vajcia a mliečne','Milk, whole, 3.25% milkfat'),
 ('171267','Mlieko polotučné 2 %','Vajcia a mliečne','Milk, reduced fat, fluid, 2% milkfat'),
 ('171284','Jogurt biely plnotučný','Vajcia a mliečne','Yogurt, plain, whole milk'),
 ('170894','Grécky jogurt bez tuku','Vajcia a mliečne','Yogurt, Greek, plain, nonfat'),
 ('172182','Cottage (zrnitý syr) 2 %','Vajcia a mliečne','Cheese, cottage, lowfat, 2% milkfat'),
 ('170845','Mozzarella plnotučná','Vajcia a mliečne','Cheese, mozzarella, whole milk'),
 ('170848','Parmezán','Vajcia a mliečne','Cheese, parmesan, hard'),
 ('173430','Maslo nesolené','Tuky a orechy','Butter, without salt'),
 ('171413','Olivový olej','Tuky a orechy','Oil, olive, salad or cooking'),
 ('172336','Repkový olej','Tuky a orechy','Oil, canola'),
 ('170567','Mandle','Tuky a orechy','Nuts, almonds'),
 ('170187','Vlašské orechy','Tuky a orechy','Nuts, walnuts, english'),
 ('170581','Lieskové orechy','Tuky a orechy','Nuts, hazelnuts or filberts'),
 ('170562','Slnečnicové semienka','Tuky a orechy','Seeds, sunflower seed kernels, dried'),
 ('170556','Tekvicové semienka','Tuky a orechy','Seeds, pumpkin and squash seed kernels, dried'),
 ('170554','Chia semienka','Tuky a orechy','Seeds, chia seeds, dried'),
 ('169414','Ľanové semienka','Tuky a orechy','Seeds, flaxseed'),
 ('172470','Arašidové maslo bez soli','Tuky a orechy','Peanut butter, smooth style, without salt'),
 ('169756','Ryža biela surová','Obilniny a strukoviny','Rice, white, long-grain, regular, raw, unenriched'),
 ('169757','Ryža biela varená','Obilniny a strukoviny','Rice, white, long-grain, regular, unenriched, cooked'),
 ('169703','Ryža natural surová','Obilniny a strukoviny','Rice, brown, long-grain, raw'),
 ('168927','Cestoviny suché','Obilniny a strukoviny','Pasta, dry, unenriched'),
 ('168928','Cestoviny varené','Obilniny a strukoviny','Pasta, cooked, unenriched, without added salt'),
 ('169705','Ovsené vločky','Obilniny a strukoviny','Oats'),
 ('170685','Pohánka suchá','Obilniny a strukoviny','Buckwheat groats, roasted, dry'),
 ('170686','Pohánka varená','Obilniny a strukoviny','Buckwheat groats, roasted, cooked'),
 ('169702','Pšeno','Obilniny a strukoviny','Millet, raw'),
 ('168874','Quinoa suchá','Obilniny a strukoviny','Quinoa, uncooked'),
 ('172420','Šošovica suchá','Obilniny a strukoviny','Lentils, raw'),
 ('172421','Šošovica varená','Obilniny a strukoviny','Lentils, mature seeds, cooked, boiled, without salt'),
 ('173756','Cícer suchý','Obilniny a strukoviny','Chickpeas (garbanzo beans, bengal gram), mature seeds, raw'),
 ('173757','Cícer varený','Obilniny a strukoviny','Chickpeas (garbanzo beans, bengal gram), mature seeds, cooked, boiled, without salt'),
 ('175193','Fazuľa červená suchá','Obilniny a strukoviny','Beans, kidney, all types, mature seeds, raw'),
 ('169761','Pšeničná múka hladká','Obilniny a strukoviny','Wheat flour, white, all-purpose, unenriched'),
 ('172688','Chlieb celozrnný pšeničný','Obilniny a strukoviny','Bread, whole-wheat, commercially prepared'),
 ('172684','Chlieb ražný','Obilniny a strukoviny','Bread, rye'),
 ('171077','Kuracie prsia bez kože surové','Mäso a ryby','Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw'),
 ('173627','Kuracie stehno bez kože surové','Mäso a ryby','Chicken, broilers or fryers, dark meat, thigh, meat only, raw'),
 ('171098','Morčacie prsia surové','Mäso a ryby','Turkey, whole, breast, meat only, raw'),
 ('171796','Mleté hovädzie 15 % tuku surové','Mäso a ryby','Beef, ground, 85% lean meat / 15% fat, raw'),
 ('168249','Bravčová panenka surová','Mäso a ryby','Pork, fresh, loin, tenderloin, separable lean only, raw'),
 ('175167','Losos chovaný surový','Mäso a ryby','Fish, salmon, Atlantic, farmed, raw'),
 ('171955','Treska surová','Mäso a ryby','Fish, cod, Atlantic, raw'),
 ('173717','Pstruh dúhový surový','Mäso a ryby','Fish, trout, rainbow, farmed, raw'),
 ('173709','Tuniak vo vlastnej šťave (odkvapkaný)','Mäso a ryby','Fish, tuna, light, canned in water, drained solids'),
 ('169640','Med','Iné','Honey'),
 ('169655','Cukor biely','Iné','Sugars, granulated'),
]
NUT = {'1008':'kcal','1003':'protein','1004':'fat','1005':'carbsByDiff','1079':'fiber','2000':'sugars','1258':'satFat','1093':'sodiumMg'}
desc = {r['fdc_id']: r['description'] for r in csv.DictReader(open(D+'food.csv', encoding='utf-8'))}
ids = {s[0] for s in SEL}
vals = {i: {} for i in ids}
with open(D+'food_nutrient.csv', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        if r['fdc_id'] in ids and r['nutrient_id'] in NUT:
            vals[r['fdc_id']][NUT[r['nutrient_id']]] = float(r['amount'])
out, problems = [], []
for fid, sk, cat, expect in SEL:
    d = desc.get(fid, '')
    if not d.startswith(expect): problems.append(f'{fid}: "{d}" != "{expect}"')
    v = vals[fid]
    for k in ('kcal', 'protein', 'fat', 'carbsByDiff'):
        if k not in v: problems.append(f'{fid} {sk}: chýba {k}')
    fiber = v.get('fiber')
    carbs = None if 'carbsByDiff' not in v else max(0.0, v['carbsByDiff'] - (fiber or 0))
    per = {
        'kcal': round(v.get('kcal', 0)),
        'fat': round(v.get('fat', 0), 2),
        'satFat': None if 'satFat' not in v else round(v['satFat'], 2),
        'carbs': None if carbs is None else round(carbs, 2),
        'sugars': None if 'sugars' not in v else round(v['sugars'], 2),
        'fiber': None if fiber is None else round(fiber, 2),
        'protein': round(v.get('protein', 0), 2),
        'salt': None if 'sodiumMg' not in v else round(v['sodiumMg'] / 1000 * 2.5, 3),
    }
    out.append({'id': 'usda-' + fid, 'fdcId': int(fid), 'name': sk, 'cat': cat, 'usda': d, 'per100': per})
if problems:
    print('\n'.join(problems), file=sys.stderr); sys.exit(1)
js = ('// Vygenerované skriptom z USDA FoodData Central, SR Legacy (apríl 2018), CC0 1.0 – voľné dielo.\n'
      '// Zdroj: U.S. Department of Agriculture, Agricultural Research Service. FoodData Central. https://fdc.nal.usda.gov/\n'
      '// Prevod na EÚ označovanie (nariadenie 1169/2011): sacharidy = „Carbohydrate, by difference“ − vláknina; soľ = sodík × 2,5.\n'
      '// NEUPRAVOVAŤ RUČNE.\n'
      'export const BASE_FOODS = ' + json.dumps(out, ensure_ascii=False, indent=0).replace('\n', '') .replace('},{', '},\n{') + ';\n')
open(sys.argv[1], 'w', encoding='utf-8').write(js)
print(len(out), 'potravín')
