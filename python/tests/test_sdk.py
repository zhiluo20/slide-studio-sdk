# SPDX-License-Identifier: Apache-2.0
import unittest
from slidestudio_sdk import (
    create_deck,
    add_slide,
    set_slide_background,
    mesh_gradient,
    add_text,
    add_shape,
    pack_sld,
    unpack_sld,
    create_code_component_asset,
    create_code_animation_asset,
    create_scene_3d_asset,
    create_flowing_background_asset,
    pack_asset,
    unpack_asset,
    to_native_operation,
)


class SlideStudioPythonSDKTests(unittest.TestCase):
    def test_deck_roundtrip_with_flowing_mesh_and_shapes(self):
        deck = create_deck("RNA Atlas")
        s0 = deck["slides"][0]
        set_slide_background(deck, s0["id"], mesh_preset="aurora", animated=True, flow_speed=1.3)
        add_shape(deck, s0["id"], "roundedRectangle", x=100, y=180, width=680, height=400, corner_radius=24)
        add_text(deck, s0["id"], "Python SDK Ready", x=140, y=220, width=600, height=100, hex_color="#FFFFFF", bold=True)
        add_slide(deck, "Second Page", background="#0B101D", transition={"preset": "fade", "durationMS": 500, "direction": "left"})

        packed = pack_sld(deck)
        manifest, restored = unpack_sld(packed)
        self.assertEqual(manifest["formatVersion"], 75)
        self.assertEqual(restored, deck)

    def test_layer2_assets_pack_unpack_and_compile(self):
        comp = create_code_component_asset(
            "Starfield",
            "function draw({canvas,width,height,time,parameters}){}",
            parameters=[{"name": "speed", "minimum": 0.1, "maximum": 4.0, "value": 1.0}],
        )
        manifest, restored = unpack_asset(pack_asset(comp))
        self.assertEqual(manifest["kind"], "code_component")
        self.assertEqual(restored, comp)
        op = to_native_operation(comp, "SLIDE-1")
        self.assertEqual(op["op"], "addCodeComponent")
        self.assertEqual(op["parameters"][0]["name"], "speed")

        with self.assertRaises(ValueError):
            create_code_component_asset("Bad", "fetch('https://example.com')")

        anim = create_code_animation_asset("Glow", "<div>Hi</div>", ".a{opacity:1}")
        self.assertEqual(to_native_operation(anim, "SLIDE-1")["op"], "addCodeAnimation")

        scene = create_scene_3d_asset(
            "Orb",
            [{
                "id": "orb",
                "name": "Orb",
                "primitive": "sphere",
                "pose": {"position": {"x": 0, "y": 0, "z": 0}, "rotation": {"x": 0, "y": 0, "z": 0}, "scale": {"x": 1, "y": 1, "z": 1}},
                "material": {"color": "#38BDF8", "metallic": 0.5, "roughness": 0.2},
            }],
        )
        self.assertEqual(to_native_operation(scene, "SLIDE-1")["op"], "addScene3D")

        bg = create_flowing_background_asset("Ocean", mesh_gradient("ocean", animated=True, flow_speed=1.5))
        bg_op = to_native_operation(bg, "SLIDE-1")
        self.assertEqual(bg_op["op"], "setSlideBackground")
        self.assertEqual(bg_op["animated"], True)


if __name__ == "__main__":
    unittest.main()
