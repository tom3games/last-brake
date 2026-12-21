# 救助隊員（成人女性）を1体作って GLB に書き出す。外骨格は three 側で足す
# BLENDER_USER_RESOURCES=<_assets>/_tools/blender-mpfb blender -b -P make_hero.py -- 出力.glb 減らす割合
import bpy, sys, os
a = sys.argv[sys.argv.index('--') + 1:]
out, ratio = a[0], float(a[1])
H = os.path.expanduser('~/Desktop/claudecode/_assets/makehuman')
bpy.ops.preferences.addon_enable(module='bl_ext.blender_org.mpfb')
from bl_ext.blender_org.mpfb.services.humanservice import HumanService as S
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
m = dict(gender=0.0, age=0.54, muscle=0.68, weight=0.42, proportions=0.8, height=0.62, cupsize=0.45, firmness=0.7,
         race=dict(asian=0.85, caucasian=0.15, african=0.0))
h = S.create_human(macro_detail_dict=m, scale=0.1)
rig = S.add_builtin_rig(h, 'game_engine')
S.set_character_skin(f'{H}/skins/young_asian_female/young_asian_female.mhmat', h, skin_type='GAMEENGINE')
for t, n in [('Eyes', 'eyes/low-poly/low-poly'), ('Eyebrows', 'eyebrows/eyebrow010/eyebrow010'),
             ('Eyelashes', 'eyelashes/eyelashes01/eyelashes01'),
             ('Hair', 'hair/ponytail01/ponytail01'),
             ('Clothes', 'clothes/female_sportsuit01/female_sportsuit01'), ('Clothes', 'clothes/shoes06/shoes06')]:
    try:
        S.add_mhclo_asset(f'{H}/{n}.mhclo', h, asset_type=t, subdiv_levels=0, material_type='GAMEENGINE')
    except Exception as e:
        print('MP fail', n, repr(e)[:200])

for o in list(bpy.data.objects):
    if o.type != 'MESH':
        continue
    bpy.context.view_layer.objects.active = o
    if o.data.shape_keys:
        o.shape_key_add(name='mix', from_mix=True)
        kb = o.data.shape_keys.key_blocks
        while len(kb) > 1:
            o.shape_key_remove(kb[0])
        o.shape_key_remove(kb[0])
    for md in list(o.modifiers):
        if md.type == 'ARMATURE':
            continue
        try:
            bpy.ops.object.modifier_apply(modifier=md.name)
        except Exception as e:
            print('MP apply fail', o.name, md.name, repr(e)[:120])
    if ratio < 0.999 and len(o.data.polygons) > 3000:
        d = o.modifiers.new('dec', 'DECIMATE')
        d.ratio = ratio
        while o.modifiers.find('dec') > 0:
            bpy.ops.object.modifier_move_up(modifier='dec')
        bpy.ops.object.modifier_apply(modifier='dec')
    print('MP', o.name, len(o.data.polygons), [x.name for x in o.data.materials])

for img in bpy.data.images:
    if img.size[0] > 1024:
        img.scale(1024, 1024)
print('MP rig', rig.name, [b.name for b in rig.data.bones])
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_morph=False,
                          export_image_format='WEBP', export_skins=True, use_selection=False)
print('MP done', out)
