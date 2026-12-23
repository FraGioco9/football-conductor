/** #1153 — immutable V4.3 appearance catalog. All unconditional axes sum to
 * 100; hairstyle choices are equiprobable within compatible length/texture
 * groups. Tags are selection constraints, not image prompt tokens.
 */
const freezeRows=rows=>Object.freeze(rows.map(row=>Object.freeze(row)));
const rows={
 face:[
  ["oval face",12,"oval"],
  ["broad oval face",8,"oval"],
  ["narrow oval face",7,"oval"],
  ["elongated oval face",5,"oval"],
  ["round face",8,"round"],
  ["compact round face",5,"round"],
  ["broad round face",5,"round"],
  ["square face",8,"square"],
  ["broad square face",5,"square"],
  ["compact square face",4,"square"],
  ["rectangular face",6,"rect"],
  ["elongated rectangular face",5,"rect"],
  ["narrow rectangular face",4,"rect"],
  ["diamond-shaped face",4,"diamond"],
  ["elongated diamond-shaped face",3,"diamond"],
  ["heart-shaped face",4,"heart"],
  ["broad heart-shaped face",2,"heart"],
  ["pear-shaped face",2,"pear"],
  ["elongated pear-shaped face",1,"pear"],
  ["trapezoidal face",2,"trap"]
 ],
 cheekFullness:[
  ["medium cheek fullness",21],
  ["full cheeks",13],
  ["slender cheeks",12],
  ["slightly hollow cheeks",9],
  ["high soft cheekbones",12],
  ["high defined cheekbones",8],
  ["low broad cheekbones",8],
  ["broad lower cheeks",7],
  ["mildly unequal cheek fullness",6],
  ["compact rounded cheeks",4]
 ],
 complexion:[
  ["very pale cool skin",4],
  ["very fair neutral skin",5],
  ["fair pink-toned skin",5],
  ["fair warm skin",7],
  ["light neutral skin",7],
  ["light golden skin",7],
  ["light olive skin",7],
  ["medium neutral skin",8],
  ["medium olive skin",8],
  ["medium warm tan skin",8],
  ["medium golden-brown skin",7],
  ["medium brown skin",7],
  ["rich warm brown skin",6],
  ["deep brown skin",6],
  ["very deep warm brown skin",5],
  ["very deep cool brown skin",3]
 ],
 eyeColor:[
  ["very dark brown eyes",18],
  ["dark brown eyes",20],
  ["medium brown eyes",19],
  ["light brown eyes",9],
  ["golden amber eyes",5],
  ["brown-green hazel eyes",9],
  ["green eyes",5],
  ["gray-green eyes",3],
  ["blue-gray eyes",5],
  ["clear blue eyes",4],
  ["slate gray eyes",2],
  ["olive-green eyes",1]
 ],
 eyeShape:[
  ["almond-shaped eyes",16],
  ["rounded almond eyes",11],
  ["rounded eyes",9],
  ["narrow almond eyes",9],
  ["hooded eyes",10],
  ["deep-set eyes",8],
  ["prominent eyes",5],
  ["downturned outer corners",7],
  ["upturned outer corners",6],
  ["straight outer corners",5],
  ["low eyelid crease",5],
  ["high eyelid crease",3],
  ["monolid eyes",4],
  ["slightly unequal eyelids",2]
 ],
 eyeSpacing:[
  ["medium eye spacing",30],
  ["slightly close-set eyes",19],
  ["close-set eyes",9],
  ["slightly wide-set eyes",19],
  ["wide-set eyes",10],
  ["moderately wide-set eyes",8],
  ["slightly unequal eye spacing",5]
 ],
 eyebrows:[
  ["medium straight brows",11],
  ["thick straight brows",10],
  ["thin straight brows",7],
  ["medium softly arched brows",10],
  ["thick arched brows",7],
  ["thin arched brows",5],
  ["low-set heavy brows",8],
  ["high-set fine brows",5],
  ["bushy unstyled brows",8],
  ["short brows",4],
  ["long gently tapered brows",6],
  ["rounded brows",5],
  ["angular brows",5],
  ["sparse brows",4],
  ["unequal brow heights",3],
  ["broad flat brows",2]
 ],
 noseBridge:[
  ["straight medium bridge",16],
  ["straight narrow bridge",10],
  ["straight broad bridge",10],
  ["high prominent bridge",10],
  ["low bridge",10],
  ["gently convex bridge",9],
  ["gently concave bridge",6],
  ["short bridge",7],
  ["long bridge",7],
  ["bridge with small hump",6],
  ["slightly crooked bridge",5],
  ["wide flat bridge",4]
 ],
 noseTip:[
  ["rounded medium nose tip",17],
  ["broad rounded tip",11],
  ["narrow pointed tip",9],
  ["soft bulbous tip",9],
  ["gently upturned tip",9],
  ["gently downturned tip",8],
  ["flat broad tip",7],
  ["small compact tip",8],
  ["longer projecting tip",6],
  ["wide nostril base",7],
  ["narrow nostril base",6],
  ["slightly unequal nostrils",3]
 ],
 jaw:[
  ["medium softly defined jaw",14,"medium"],
  ["soft curved jaw",12,"medium"],
  ["rounded jaw",10,"medium"],
  ["gently tapered jaw",10,"narrow"],
  ["narrow jaw",8,"narrow"],
  ["wide square jaw",9,"wide"],
  ["broad rounded jaw",8,"wide"],
  ["angular medium jaw",8,"medium"],
  ["short compact jaw",6,"medium"],
  ["long angular jaw",5,"medium"],
  ["broad sloping jaw",6,"wide"],
  ["slightly unequal jaw contour",4,"medium"]
 ],
 chin:[
  ["medium rounded chin",18,"medium"],
  ["small rounded chin",12,"narrow"],
  ["narrow tapered chin",10,"narrow"],
  ["broad rounded chin",12,"wide"],
  ["square chin",11,"wide"],
  ["flat medium chin",9,"medium"],
  ["slightly recessed chin",8,"medium"],
  ["slightly projecting chin",8,"medium"],
  ["subtle cleft chin",7,"medium"],
  ["slightly off-center chin",5,"medium"]
 ],
 forehead:[
  ["medium forehead height",22],
  ["short forehead",13],
  ["tall forehead",13],
  ["narrow forehead",9],
  ["wide forehead",11],
  ["gently sloping forehead",8],
  ["upright forehead",8],
  ["rounded forehead",7],
  ["flat broad forehead",5],
  ["slightly uneven forehead contours",4]
 ],
 mouth:[
  ["medium relaxed mouth width",23],
  ["narrow mouth",13],
  ["broad mouth",13],
  ["small compact mouth",9],
  ["long horizontal mouth",9],
  ["gently downturned mouth corners",8],
  ["gently upturned mouth corners",7],
  ["straight mouth corners",8],
  ["one lower mouth corner",6],
  ["slightly off-center mouth",4]
 ],
 lips:[
  ["medium proportionate lips",19],
  ["thin lips",14],
  ["full lips",12],
  ["full lower lip",13],
  ["full upper lip",8],
  ["thin upper lip and medium lower lip",10],
  ["defined cupid bow",7],
  ["flat upper lip contour",6],
  ["soft rounded lip contour",7],
  ["slightly unequal lip contour",4]
 ],
 ears:[
  ["medium close-set ears",15],
  ["medium outward ears",13],
  ["small close-set ears",10],
  ["large close-set ears",8],
  ["large outward ears",8],
  ["rounded ears",10],
  ["narrow ears",8],
  ["broad ears",7],
  ["attached earlobes",8],
  ["free earlobes",7],
  ["one slightly protruding ear",4],
  ["slightly unequal ear size",2]
 ],
 hairLength:[
  ["bald",4],
  ["very short",18],
  ["short",36],
  ["medium",29],
  ["longer",13]
 ],
 hairTexture:[
  ["fine straight",8,"straight"],
  ["medium straight",12,"straight"],
  ["coarse straight",7,"straight"],
  ["loose waves",11,"wavy"],
  ["medium waves",11,"wavy"],
  ["strong waves",8,"wavy"],
  ["loose curls",10,"curly"],
  ["springy curls",9,"curly"],
  ["tight curls",7,"curly"],
  ["loose coils",6,"coily"],
  ["dense coils",7,"coily"],
  ["tight kinky coils",4,"coily"]
 ],
 hairColor:[
  ["black",25],
  ["dark brown",22],
  ["medium brown",14],
  ["light brown",9],
  ["dark blond",6],
  ["golden blond",5],
  ["ash blond",4],
  ["auburn",3],
  ["copper red",2],
  ["dark chestnut",2],
  ["sandy blond",1],
  ["deep red-brown",1],
  ["very light blond",1],
  ["bleached platinum blond",1.5,"dyed"],
  ["dyed golden blond",1.2,"dyed"],
  ["dark hair with blond tips",1,"dyed"],
  ["brown hair with light highlights",0.8,"dyed"],
  ["dark hair with copper highlights",0.5,"dyed"]
 ],
 hairDensity:[
  ["medium even hair density",28],
  ["thick natural hair",20],
  ["fine lower density",12,"thin"],
  ["sparse crown",8,"thin"],
  ["dense crown",9],
  ["uneven density",8],
  ["slightly thin temples",9,"thin"],
  ["low even hair density",6,"thin"]
 ],
 hairline:[
  ["regular hairline",24],
  ["rounded hairline",13],
  ["straight hairline",12],
  ["widow peak",10],
  ["slightly irregular hairline",11],
  ["higher temples",9],
  ["receding temples",5],
  ["low hairline",7],
  ["asymmetric temple hairline",5],
  ["high but even hairline",4]
 ],
 facialHair:[
  ["clean shaven",30,"shaven"],
  ["light even stubble",8,"light"],
  ["three-day stubble",7,"light"],
  ["uneven light stubble",5,"light"],
  ["sparse chin and upper lip stubble",5,"light"],
  ["short boxed beard",5,"short"],
  ["short natural full beard",6,"short"],
  ["short patchy beard",4,"short"],
  ["short rounded beard",4,"short"],
  ["short square beard",3,"short"],
  ["short chinstrap beard",2,"short"],
  ["medium full beard",3,"long"],
  ["medium rounded beard",2,"long"],
  ["medium tapered beard",2,"long"],
  ["longer neatly trimmed beard",2,"long"],
  ["thin moustache",2,"moustache"],
  ["full chevron moustache",2,"moustache"],
  ["short natural moustache with light stubble",2,"moustache"],
  ["short goatee",2,"other"],
  ["disconnected goatee",1.5,"other"],
  ["short Van Dyke beard",1.5,"other"],
  ["long natural sideburns",1,"other"]
 ],
 skinTexture:[
  ["visible natural pores",22],
  ["fine pores",12],
  ["more visible nose and cheek pores",11],
  ["uneven skin texture",10],
  ["slightly oily forehead",8],
  ["dry matte skin",7],
  ["mild under-eye shadows",9],
  ["subtle smile lines",7],
  ["light forehead expression lines",6],
  ["soft uneven skin tone",8]
 ],
 skinMark:[
  ["no conspicuous facial mark",34],
  ["light nose freckles",7],
  ["freckles across nose and cheeks",5],
  ["scattered cheek freckles",4],
  ["single small left cheek mole",5],
  ["single small right cheek mole",5],
  ["tiny chin mole",3],
  ["small temple mole",3],
  ["few small facial moles",3],
  ["minor cheek blemishes",6],
  ["faint acne marks",5],
  ["small eyebrow scar",3],
  ["tiny cheek scar",3],
  ["faint chin scar",2],
  ["one subtle cheek dimple",4],
  ["two shallow cheek dimples",3],
  ["small eyebrow slit",4],
  ["faint natural under-eye creases",1]
 ]
};
export const V43_TRAITS=Object.freeze(Object.fromEntries(
 Object.entries(rows).map(([key,opts])=>[key,freezeRows(opts)])
));
const styles={
 "very short":{
  straight:["shaved buzz cut","very short crew cut","very short blunt crop","very short induction cut","very short low fade"],
  wavy:["very short clipped waves","very short wavy crew cut","very short wave fade","very short textured brush cut","very short tight wave crop"],
  curly:["very short curly buzz cut","very short curly high fade","very short curly low fade","very short close curls","very short curly caesar crop"],
  coily:["very short natural coily crop","very short coily temple fade","very short even coiled cut","very short sponge-textured coils","very short coily high fade"]
 },
 "short":{
  straight:["short French crop with blunt fringe","short straight side part","short textured quiff","short straight taper","short straight caesar cut","short slicked-back side taper","short military crew cut"],
  wavy:["short wavy French crop","short swept wavy fringe","short wavy quiff","short wavy taper fade","short messy wavy crop","short natural wavy side part","short wavy brushed-back cut"],
  curly:["short natural curls","short curly top with low fade","short curly fringe","short curly undercut","short curly taper","short cropped curly mullet","short tousled curls"],
  coily:["short natural afro","short coily high-top fade","short low fade with coily top","short two-strand twists","short sponge coils with taper","short tightly curved coils","short coily temple taper"]
 },
 "medium":{
  straight:["medium straight curtain fringe","medium straight swept-back hair","medium straight side part","medium straight layered crop","medium straight textured mullet","medium straight fringe over forehead"],
  wavy:["medium wavy curtain fringe","medium wavy swept-back cut","medium natural wavy mullet","medium wavy side sweep","medium loose waves around the ears","medium layered wavy fringe"],
  curly:["medium curly fringe","medium natural round curls","medium curly mullet","medium curly swept-back hair","medium loose curly side part","medium curly taper with rounded top"],
  coily:["medium natural afro","medium two-strand twists","medium short locs","medium cornrows pulled back","medium loosely shaped coils","medium coily high-top"]
 },
 "longer":{
  straight:["long straight hair tucked behind the ears","long straight tied-back hair","long straight middle part","long straight low ponytail"],
  wavy:["long loose wavy hair","long wavy low ponytail","long wavy hair tied in a bun","long wavy layered cut"],
  curly:["long loose curly hair","long curly hair tied back","long curly rounded layers","long curly low ponytail"],
  coily:["long natural afro","long locs worn loose","long locs tied back","long braids pulled back","long two-strand twists"]
 }
};
export const V43_STYLES=Object.freeze(Object.fromEntries(
 Object.entries(styles).map(([length,groups])=>[length,Object.freeze(Object.fromEntries(
  Object.entries(groups).map(([texture,options])=>[texture,Object.freeze(options)])
 ))])
));
export const V43_BALD=Object.freeze({
 hairTexture:'no visible scalp hair texture',hairColor:'no visible scalp hair',
 hairDensity:'no scalp hair',hairline:'no visible hairline',hairStyle:'naturally bald scalp'
});
export const V43_BODY_VARIANTS=Object.freeze({
 slim:Object.freeze(['narrow shoulders and lightly framed arms','slender torso and a naturally narrow chest','slight shoulders and a long-looking lean torso','compact slender torso and slim arms']),
 'lean-fit':Object.freeze(['lean compact torso with gently conditioned arms','slender chest and moderate shoulder width','long-looking lean upper body and lightly trained arms','lean shoulders with an unsculpted midsection']),
 'average-fit':Object.freeze(['medium-width chest and ordinary arms','average shoulders and a softer waist','compact proportionate torso and ordinary arms','slightly broader chest with restrained definition']),
 sturdy:Object.freeze(['wide shoulders and a naturally robust torso','compact broad chest and sturdy arms','solid frame with a softly rounded waist','broad upper body with moderate natural muscle tone']),
 muscular:Object.freeze(['developed shoulders and substantial natural arms','strong broad chest and unsculpted waist','developed upper arms and balanced shoulders','prominent natural shoulders with proportionate torso'])
});
export const V43_TRAIT_KEYS=Object.freeze([...Object.keys(V43_TRAITS),'hairStyle']);
export const V43_STYLE_COUNT=1+Object.values(V43_STYLES).flatMap(Object.values).reduce((n,styles)=>n+styles.length,0);
export const V43_OPTION_COUNT=Object.values(V43_TRAITS).reduce((n,options)=>n+options.length,0)+V43_STYLE_COUNT;
