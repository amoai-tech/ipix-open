-- IPI-1534: import 49 reviewed text-only photography references.
-- Legacy shoot.shot_type_references, read-only snapshot 2026-12-07.
-- Data-only migration; no source UUIDs, timestamps, customer records or media.
-- Existing content is never overwritten; a mismatch aborts atomically.
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $seed$
declare
  expected jsonb := $catalog$[
    {"reference_key":"accessories_flat_lay_flat_lay_styled","category":"accessories","subcategory":"flat_lay","angle":"Flat lay styled","description":"Overhead flat lay with complementary styling items","channel_fit":["instagram_feed","pinterest"],"model_type":null,"background":"lifestyle","tags":["accessories","flat_lay","overhead","styled"]},
    {"reference_key":"accessories_model_on_model_worn","category":"accessories","subcategory":"model","angle":"On-model worn","description":"Accessory worn by model — jewelry, bag, sunglasses","channel_fit":["instagram_feed","tiktok"],"model_type":"half_body","background":"lifestyle","tags":["accessories","model","worn","lifestyle"]},
    {"reference_key":"accessories_product_45_angle","category":"accessories","subcategory":"product","angle":"45° angle","description":"Classic 45° angle on white — shows depth and form","channel_fit":["amazon","shopify_pdp"],"model_type":null,"background":"white","tags":["accessories","45deg","white"]},
    {"reference_key":"accessories_product_detail_close_up","category":"accessories","subcategory":"product","angle":"Detail close-up","description":"Hardware, stitching, texture, or logo close-up","channel_fit":["shopify_pdp"],"model_type":null,"background":"white","tags":["accessories","detail","close_up","hardware"]},
    {"reference_key":"accessories_product_hero_white","category":"accessories","subcategory":"product","angle":"Hero white","description":"Clean white background hero shot, front facing","channel_fit":["amazon","shopify_pdp"],"model_type":null,"background":"white","tags":["accessories","hero","white","clean"]},
    {"reference_key":"accessories_product_lifestyle_styled","category":"accessories","subcategory":"product","angle":"Lifestyle styled","description":"Accessory with context props and styled surface","channel_fit":["instagram_feed","tiktok"],"model_type":null,"background":"lifestyle","tags":["accessories","lifestyle","styled","props"]},
    {"reference_key":"ai_services_ai_ai_campaign","category":"ai_services","subcategory":"ai","angle":"AI campaign","description":"Cohesive 5-image AI-generated campaign from a single product shot","channel_fit":["instagram_feed","instagram_story","website"],"model_type":null,"background":"lifestyle","tags":["ai","campaign","cohesive"]},
    {"reference_key":"ai_services_ai_ai_lifestyle","category":"ai_services","subcategory":"ai","angle":"AI lifestyle","description":"AI-generated model or scene surrounding the product","channel_fit":["instagram_feed","tiktok"],"model_type":null,"background":"lifestyle","tags":["ai","lifestyle","generated"]},
    {"reference_key":"ai_services_ai_ai_model","category":"ai_services","subcategory":"ai","angle":"AI model","description":"AI-generated model wearing the product","channel_fit":["shopify_pdp","instagram_feed"],"model_type":"full_body","background":"lifestyle","tags":["ai","model","generated","fashion"]},
    {"reference_key":"ai_services_ai_background_replacement","category":"ai_services","subcategory":"ai","angle":"Background replacement","description":"Swap white studio background for a lifestyle scene or gradient","channel_fit":["shopify_pdp","instagram_feed"],"model_type":null,"background":"lifestyle","tags":["ai","background","replacement"]},
    {"reference_key":"ai_services_ai_scene_generation","category":"ai_services","subcategory":"ai","angle":"Scene generation","description":"Full AI-generated product scene with environment and lighting","channel_fit":["instagram_feed","website"],"model_type":null,"background":"lifestyle","tags":["ai","scene","environment","generated"]},
    {"reference_key":"beauty_product_45_hero","category":"beauty","subcategory":"product","angle":"45° hero","description":"Classic three-quarter angle on white background","channel_fit":["amazon","shopify_pdp"],"model_type":null,"background":"white","tags":["beauty","45deg","hero","product"]},
    {"reference_key":"beauty_product_cap_lid_close_up","category":"beauty","subcategory":"product","angle":"Cap / lid close-up","description":"Focus on packaging detail — cap, lid, pump, or label","channel_fit":["shopify_pdp"],"model_type":null,"background":"white","tags":["beauty","detail","packaging","product"]},
    {"reference_key":"beauty_product_detail_texture","category":"beauty","subcategory":"product","angle":"Detail texture","description":"Extreme close-up of product texture, finish, or formula","channel_fit":["shopify_pdp","instagram_feed"],"model_type":null,"background":"white","tags":["beauty","detail","texture","macro","product"]},
    {"reference_key":"beauty_product_group_range","category":"beauty","subcategory":"product","angle":"Group / range","description":"Multiple products from the same range grouped together","channel_fit":["instagram_feed","website"],"model_type":null,"background":"white","tags":["beauty","group","range","campaign","product"]},
    {"reference_key":"beauty_product_hero_overhead","category":"beauty","subcategory":"product","angle":"Hero overhead","description":"Top-down flat lay of product on white or gradient background","channel_fit":["amazon","shopify_pdp"],"model_type":null,"background":"white","tags":["beauty","overhead","hero","product"]},
    {"reference_key":"beauty_product_lifestyle_styled","category":"beauty","subcategory":"product","angle":"Lifestyle styled","description":"Product with complementary props and lifestyle context","channel_fit":["instagram_feed","tiktok"],"model_type":null,"background":"lifestyle","tags":["beauty","lifestyle","styled","product"]},
    {"reference_key":"beauty_product_on_model_in_use","category":"beauty","subcategory":"product","angle":"On-model in-use","description":"Model applying or using the product — hands or face visible","channel_fit":["instagram_feed","tiktok"],"model_type":"hands","background":"lifestyle","tags":["beauty","model","in_use","hands","product"]},
    {"reference_key":"beauty_product_side_profile","category":"beauty","subcategory":"product","angle":"Side profile","description":"Direct side view showing packaging silhouette","channel_fit":["shopify_pdp","amazon"],"model_type":null,"background":"white","tags":["beauty","side","profile","product"]},
    {"reference_key":"beauty_product_splash_pour","category":"beauty","subcategory":"product","angle":"Splash / pour","description":"Liquid product captured in motion — pour, splash, or drip","channel_fit":["instagram_feed","website"],"model_type":null,"background":"custom_backdrop","tags":["beauty","splash","pour","motion","product"]},
    {"reference_key":"beauty_swatch_application_brush","category":"beauty","subcategory":"swatch","angle":"Application brush","description":"Swatch applied with a brush showing color payoff","channel_fit":["shopify_pdp"],"model_type":"hands","background":"white","tags":["beauty","swatch","brush","application"]},
    {"reference_key":"beauty_swatch_color_range_spread","category":"beauty","subcategory":"swatch","angle":"Color range spread","description":"All shades arranged in a gradient or fan spread","channel_fit":["shopify_pdp","instagram_feed"],"model_type":null,"background":"white","tags":["beauty","swatch","color","range"]},
    {"reference_key":"beauty_swatch_comparison_spread","category":"beauty","subcategory":"swatch","angle":"Comparison spread","description":"Multiple shades swatched side-by-side on skin for comparison","channel_fit":["shopify_pdp","instagram_feed"],"model_type":"hands","background":"white","tags":["beauty","swatch","comparison","skin"]},
    {"reference_key":"beauty_swatch_macro_texture","category":"beauty","subcategory":"swatch","angle":"Macro texture","description":"Extreme close-up of a single swatch on skin showing texture and finish","channel_fit":["shopify_pdp","instagram_feed"],"model_type":"hands","background":"white","tags":["beauty","swatch","macro","texture","skin"]},
    {"reference_key":"clothing_flat_lay_back_flat_lay","category":"clothing","subcategory":"flat_lay","angle":"Back flat lay","description":"Rear view flat lay on white background","channel_fit":["shopify_pdp","amazon"],"model_type":null,"background":"white","tags":["flat_lay","back","clothing"]},
    {"reference_key":"clothing_flat_lay_detail_flat_lay","category":"clothing","subcategory":"flat_lay","angle":"Detail flat lay","description":"Close-up of fabric, label, or care tag","channel_fit":["shopify_pdp"],"model_type":null,"background":"white","tags":["flat_lay","detail","texture","clothing"]},
    {"reference_key":"clothing_flat_lay_front_flat_lay","category":"clothing","subcategory":"flat_lay","angle":"Front flat lay","description":"Garment laid flat, front facing, white background","channel_fit":["shopify_pdp","amazon"],"model_type":null,"background":"white","tags":["flat_lay","front","clothing"]},
    {"reference_key":"clothing_flat_lay_knolling","category":"clothing","subcategory":"flat_lay","angle":"Knolling","description":"Top-down overhead organization of all items","channel_fit":["instagram_feed","instagram_story","pinterest"],"model_type":null,"background":"white","tags":["flat_lay","knolling","overhead","clothing"]},
    {"reference_key":"clothing_flat_lay_styled_flat_lay","category":"clothing","subcategory":"flat_lay","angle":"Styled flat lay","description":"Garment with props, accessories, and lifestyle context","channel_fit":["instagram_feed","pinterest"],"model_type":null,"background":"lifestyle","tags":["flat_lay","styled","lifestyle","clothing"]},
    {"reference_key":"clothing_ghost_ghost_3_4","category":"clothing","subcategory":"ghost","angle":"Ghost 3/4","description":"Three-quarter angle view on ghost mannequin","channel_fit":["shopify_pdp","website"],"model_type":null,"background":"white","tags":["ghost","3/4","mannequin","clothing"]},
    {"reference_key":"clothing_ghost_ghost_back","category":"clothing","subcategory":"ghost","angle":"Ghost back","description":"Full back view on ghost mannequin","channel_fit":["shopify_pdp","amazon"],"model_type":null,"background":"white","tags":["ghost","back","mannequin","clothing"]},
    {"reference_key":"clothing_ghost_ghost_detail","category":"clothing","subcategory":"ghost","angle":"Ghost detail","description":"Close-up of collar, hem, zipper, or hardware detail on ghost mannequin","channel_fit":["shopify_pdp"],"model_type":null,"background":"white","tags":["ghost","detail","mannequin","clothing"]},
    {"reference_key":"clothing_ghost_ghost_front","category":"clothing","subcategory":"ghost","angle":"Ghost front","description":"Full front view on ghost/invisible mannequin","channel_fit":["shopify_pdp","amazon"],"model_type":null,"background":"white","tags":["ghost","front","mannequin","clothing"]},
    {"reference_key":"clothing_ghost_ghost_side","category":"clothing","subcategory":"ghost","angle":"Ghost side","description":"Side profile on ghost mannequin","channel_fit":["shopify_pdp"],"model_type":null,"background":"white","tags":["ghost","side","mannequin","clothing"]},
    {"reference_key":"clothing_model_close_up_detail_on_model","category":"clothing","subcategory":"model","angle":"Close-up detail on model","description":"Detail of garment on body — collar, cuff, texture","channel_fit":["instagram_feed","tiktok"],"model_type":"half_body","background":"lifestyle","tags":["model","detail","close_up","clothing"]},
    {"reference_key":"clothing_model_editorial_pose","category":"clothing","subcategory":"model","angle":"Editorial pose","description":"Fashion editorial style pose for campaign use","channel_fit":["instagram_feed","website"],"model_type":"full_body","background":"custom_backdrop","tags":["model","editorial","fashion","clothing"]},
    {"reference_key":"clothing_model_full_body_back","category":"clothing","subcategory":"model","angle":"Full body back","description":"Rear facing full length model shot","channel_fit":["shopify_pdp","amazon"],"model_type":"full_body","background":"studio_gradient","tags":["model","full_body","back","clothing"]},
    {"reference_key":"clothing_model_full_body_front","category":"clothing","subcategory":"model","angle":"Full body front","description":"Standing model, full length, front facing","channel_fit":["shopify_pdp","instagram_feed","amazon"],"model_type":"full_body","background":"studio_gradient","tags":["model","full_body","front","clothing"]},
    {"reference_key":"clothing_model_full_body_side","category":"clothing","subcategory":"model","angle":"Full body side","description":"Profile/side view, full length","channel_fit":["shopify_pdp"],"model_type":"full_body","background":"studio_gradient","tags":["model","full_body","side","clothing"]},
    {"reference_key":"clothing_model_half_body","category":"clothing","subcategory":"model","angle":"Half body","description":"Waist-up model shot","channel_fit":["instagram_feed","instagram_story"],"model_type":"half_body","background":"studio_gradient","tags":["model","half_body","clothing"]},
    {"reference_key":"clothing_model_lifestyle_indoor","category":"clothing","subcategory":"model","angle":"Lifestyle indoor","description":"Model in styled indoor scene wearing the garment","channel_fit":["instagram_feed","tiktok"],"model_type":"full_body","background":"lifestyle","tags":["model","lifestyle","indoor","clothing"]},
    {"reference_key":"clothing_model_lifestyle_outdoor","category":"clothing","subcategory":"model","angle":"Lifestyle outdoor","description":"Model in outdoor scene — street, nature, or editorial setting","channel_fit":["instagram_feed","tiktok","website"],"model_type":"full_body","background":"lifestyle","tags":["model","lifestyle","outdoor","clothing"]},
    {"reference_key":"clothing_model_movement_action","category":"clothing","subcategory":"model","angle":"Movement / action","description":"Model in motion — walking, spinning, jumping","channel_fit":["tiktok","instagram_reel"],"model_type":"full_body","background":"lifestyle","tags":["model","action","movement","tiktok","clothing"]},
    {"reference_key":"home_goods_lifestyle_in_use_context","category":"home_goods","subcategory":"lifestyle","angle":"In-use context","description":"Product being used in its natural context","channel_fit":["instagram_feed","tiktok"],"model_type":null,"background":"lifestyle","tags":["home_goods","in_use","lifestyle"]},
    {"reference_key":"home_goods_lifestyle_lifestyle_room_scene","category":"home_goods","subcategory":"lifestyle","angle":"Lifestyle room scene","description":"Product in a fully styled room or interior scene","channel_fit":["instagram_feed","pinterest"],"model_type":null,"background":"lifestyle","tags":["home_goods","lifestyle","room","interior"]},
    {"reference_key":"home_goods_product_45_studio","category":"home_goods","subcategory":"product","angle":"45° studio","description":"Clean 45° angle with studio lighting, neutral background","channel_fit":["amazon","shopify_pdp"],"model_type":null,"background":"white","tags":["home_goods","45deg","studio","clean"]},
    {"reference_key":"home_goods_product_detail_material","category":"home_goods","subcategory":"product","angle":"Detail material","description":"Close-up of material, texture, finish, or grain","channel_fit":["shopify_pdp"],"model_type":null,"background":"white","tags":["home_goods","detail","material","texture"]},
    {"reference_key":"home_goods_product_hero_overhead_styled","category":"home_goods","subcategory":"product","angle":"Hero overhead styled","description":"Top-down product in styled scene showing use context","channel_fit":["shopify_pdp","amazon"],"model_type":null,"background":"lifestyle","tags":["home_goods","overhead","hero","styled"]},
    {"reference_key":"home_goods_product_scale_reference","category":"home_goods","subcategory":"product","angle":"Scale reference","description":"Product shown with a human or common object to convey size","channel_fit":["amazon","shopify_pdp"],"model_type":"full_body","background":"lifestyle","tags":["home_goods","scale","reference","size"]}
  ]$catalog$::jsonb;
  actual jsonb;
begin
  -- A short lock serializes this catalog-only import and validation.
  lock table shoot.shot_type_references in share row exclusive mode;
  insert into shoot.shot_type_references (
    reference_key, category, subcategory, angle, description, channel_fit,
    model_type, background, tags
  )
  select reference_key, category, subcategory, angle, description, channel_fit,
    model_type, background, tags
  from jsonb_to_recordset(expected) as r(
    reference_key text, category text, subcategory text, angle text,
    description text, channel_fit text[], model_type text, background text, tags text[]
  )
  on conflict (reference_key) do nothing;

  select coalesce(jsonb_agg(to_jsonb(r) order by r.reference_key collate "C"), '[]'::jsonb)
    into actual
  from (
    select reference_key, category, subcategory, angle, description, channel_fit,
      model_type, background, tags
    from shoot.shot_type_references
  ) r;

  if actual is distinct from expected then
    raise exception 'Photography reference seed differs from reviewed catalog';
  end if;
end
$seed$;
