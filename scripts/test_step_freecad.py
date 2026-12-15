#!/usr/bin/env python3
"""
Headless FreeCAD (OpenCASCADE) STEP AP214 Round-Trip Verification Test.

Exports OpenCAD solids via `opencad export --format step` (testing Plane, Cylinder,
Cone, Sphere, Torus, and `stepped_shaft_coupling.cdml`), then invokes FreeCADCmd
(`Part.Shape().read(...)` + `shape.check(True)`) to confirm zero BRepCheck topology
errors, presence of exact analytical Geom* surface entities, and volume agreement.
"""

import json
import math
import os
import shutil
import subprocess
import sys
import tempfile


def generate_and_verify():
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    cli = os.path.join(repo_root, "packages", "core-sdk", "bin", "opencad.mjs")
    freecad_bin = (
        shutil.which("freecadcmd")
        or shutil.which("FreeCADCmd")
        or shutil.which("freecad.cmd")
        or next((p for p in ("/usr/bin/freecadcmd", "/snap/bin/freecad.cmd") if os.path.exists(p)), None)
    )
    if not freecad_bin:
        raise FileNotFoundError("freecadcmd / freecad.cmd not found in PATH, /usr/bin, or /snap/bin")

    fixtures = [
        {
            "name": "box",
            "expected_surfs": ["Plane"],
            "expected_vol": 20.0 * 15.0 * 10.0,
            "tol": 0.001,
            "xml": """<?xml version="1.0" encoding="UTF-8"?>
<cdml version="1.0" units="mm">
  <body>
    <chart id="c"><vars><vec3 id="p0" x="0" y="0" z="0" fixed="true"/><vec3 id="e1" x="1" y="0" z="0" fixed="true"/><vec3 id="e2" x="0" y="1" z="0" fixed="true"/></vars></chart>
    <sketch id="s" chart="c">
      <vars><point2d id="a" u="0" v="0" fixed="true"/><point2d id="b" u="20" v="0" fixed="true"/><point2d id="c2" u="20" v="15" fixed="true"/><point2d id="d" u="0" v="15" fixed="true"/></vars>
      <wire id="w" closed="true" role="outer"><line p0="a" p1="b"/><line p0="b" p1="c2"/><line p0="c2" p1="d"/><line p0="d" p1="a"/></wire>
    </sketch>
    <brep id="b1"><sweep id="sw" sketch="s" cap-ends="true"><trajectory><translate x="0" y="0" z-expr="10 * v"/></trajectory></sweep></brep>
  </body>
  <exports><tessellate target="b1"/><step target="b1" schema="AP214"/></exports>
</cdml>""",
        },
        {
            "name": "cylinder",
            "expected_surfs": ["Cylinder", "Plane"],
            "expected_vol": math.pi * 10.0 * 10.0 * 20.0,
            "tol": 0.001,
            "xml": """<?xml version="1.0" encoding="UTF-8"?>
<cdml version="1.0" units="mm">
  <body>
    <surface id="s1"><eq>x^2 + y^2 - 10^2</eq></surface>
    <region id="r1"><and><ineq id="i1" surface="s1" sense="-"/><ineq id="i2">z</ineq><ineq id="i3">20 - z</ineq></and></region>
    <brep id="b1" region="r1"/>
  </body>
  <exports><tessellate target="b1"/><step target="b1" schema="AP214"/></exports>
</cdml>""",
        },
        {
            "name": "cone_frustum",
            "expected_surfs": ["Cone", "Plane"],
            "expected_vol": (math.pi * 20.0 / 3.0) * (12.0 ** 2 + 12.0 * 6.0 + 6.0 ** 2),
            "tol": 0.015,
            "xml": """<?xml version="1.0" encoding="UTF-8"?>
<cdml version="1.0" units="mm">
  <body>
    <chart id="c"><vars><vec3 id="p0" x="0" y="0" z="0" fixed="true"/><vec3 id="e1" x="1" y="0" z="0" fixed="true"/><vec3 id="e2" x="0" y="0" z="1" fixed="true"/></vars></chart>
    <sketch id="s" chart="c">
      <vars>
        <point2d id="p0" u="0" v="0" fixed="true"/>
        <point2d id="p1" u="12" v="0" fixed="true"/>
        <point2d id="p2" u="6" v="20" fixed="true"/>
        <point2d id="p3" u="0" v="20" fixed="true"/>
      </vars>
      <wire id="w" closed="true" role="outer"><line p0="p0" p1="p1"/><line p0="p1" p1="p2"/><line p0="p2" p1="p3"/><line p0="p3" p1="p0"/></wire>
    </sketch>
    <brep id="b1"><solid_revolve sketch="s" axis_origin="vec3(0, 0, 0)" axis_direction="vec3(0, 0, 1)" angle="360.0"/></brep>
  </body>
  <exports><tessellate target="b1"/><step target="b1" schema="AP214"/></exports>
</cdml>""",
        },
        {
            "name": "sphere",
            "expected_surfs": ["Sphere"],
            "expected_vol": (4.0 / 3.0) * math.pi * (10.0 ** 3),
            "tol": 0.02,
            "xml": """<?xml version="1.0" encoding="UTF-8"?>
<cdml version="1.0" units="mm">
  <body>
    <chart id="c"><vars><vec3 id="p0" x="0" y="0" z="0" fixed="true"/><vec3 id="e1" x="1" y="0" z="0" fixed="true"/><vec3 id="e2" x="0" y="0" z="1" fixed="true"/></vars></chart>
    <sketch id="s" chart="c">
      <vars>
        <point2d id="np" u="0" v="10" fixed="true"/>
        <point2d id="sp" u="0" v="-10" fixed="true"/>
      </vars>
      <wire id="w" closed="true" role="outer">
        <param-curve id="pc" param="t" domain="0 1" u-expr="10 * cos(-PI/2 + PI * t)" v-expr="10 * sin(-PI/2 + PI * t)"/>
        <line p0="np" p1="sp"/>
      </wire>
    </sketch>
    <brep id="b1"><solid_revolve sketch="s" axis_origin="vec3(0, 0, 0)" axis_direction="vec3(0, 0, 1)" angle="360.0"/></brep>
  </body>
  <exports><tessellate target="b1"/><step target="b1" schema="AP214"/></exports>
</cdml>""",
        },
        {
            "name": "torus",
            "expected_surfs": ["Toroid"],
            "expected_vol": 2.0 * (math.pi ** 2) * 18.0 * (4.0 ** 2),
            "tol": 0.02,
            "xml": """<?xml version="1.0" encoding="UTF-8"?>
<cdml version="1.0" units="mm">
  <body>
    <chart id="c"><vars><vec3 id="p0" x="0" y="0" z="0" fixed="true"/><vec3 id="e1" x="1" y="0" z="0" fixed="true"/><vec3 id="e2" x="0" y="0" z="1" fixed="true"/></vars></chart>
    <sketch id="s" chart="c">
      <wire id="w" closed="true" role="outer">
        <param-curve id="pc" param="t" domain="0 1" u-expr="18 + 4 * cos(2 * PI * t)" v-expr="4 * sin(2 * PI * t)"/>
      </wire>
    </sketch>
    <brep id="b1"><solid_revolve sketch="s" axis_origin="vec3(0, 0, 0)" axis_direction="vec3(0, 0, 1)" angle="360.0"/></brep>
  </body>
  <exports><tessellate target="b1"/><step target="b1" schema="AP214"/></exports>
</cdml>""",
        },
        {
            "name": "stepped_shaft_coupling",
            "cdml_path": os.path.join(repo_root, "examples", "fabrication", "stepped_shaft_coupling.cdml"),
            "expected_surfs": ["Cylinder", "Plane"],
            "expected_vol": None,
            "tol": 0.02,
        },
    ]

    with tempfile.TemporaryDirectory(prefix=".opencad_step_roundtrip_", dir=repo_root) as tmpdir:
        manifest = []
        for fx in fixtures:
            cdml_path = fx.get("cdml_path")
            if not cdml_path:
                cdml_path = os.path.join(tmpdir, f"{fx['name']}.cdml")
                with open(cdml_path, "w", encoding="utf-8") as f:
                    f.write(fx["xml"])
            step_path = os.path.join(tmpdir, f"{fx['name']}.step")
            proc = subprocess.run(
                ["node", cli, "export", cdml_path, "--format", "step", "-o", step_path],
                capture_output=True,
                text=True,
                check=True,
            )
            meta = json.loads(proc.stdout.strip().splitlines()[-1])
            expected_vol = fx["expected_vol"]
            if expected_vol is None and "shaft_volume" in meta.get("probes", {}):
                expected_vol = meta["probes"]["shaft_volume"]

            manifest.append({
                "name": fx["name"],
                "step_path": step_path,
                "expected_surfs": fx["expected_surfs"],
                "expected_vol": expected_vol,
                "tol": fx["tol"],
            })

        manifest_path = os.path.join(tmpdir, "manifest.json")
        with open(manifest_path, "w", encoding="utf-8") as f:
            json.dump(manifest, f)

        fc_script = os.path.join(tmpdir, "run_freecad_check.py")
        with open(fc_script, "w", encoding="utf-8") as f:
            f.write(
                f"""import json, os, sys, traceback, FreeCAD, Part
try:
    with open({manifest_path!r}, "r") as fh:
        cases = json.load(fh)
    for c in cases:
        sh = Part.Shape()
        sh.read(c["step_path"])
        assert sh.isValid(), c["name"] + ": FreeCAD Part.Shape.isValid() returned False"
        sh.check(True)
        surfs = sorted(set(type(face.Surface).__name__ for face in sh.Faces))
        for req in c["expected_surfs"]:
            assert req in surfs, f"{{c['name']}}: missing analytical surface {{req}}, got {{surfs}}"
        vol = abs(sh.Volume)
        exp = c["expected_vol"]
        err = abs(vol - exp) / exp if exp else 0.0
        assert err <= c["tol"], f"{{c['name']}}: volume {{vol:.4f}} vs expected {{exp:.4f}} (err={{err*100:.3f}}%)"
        print(f"  [PASS FreeCAD] {{c['name']}}: faces={{len(sh.Faces)}} surfs={{surfs}} vol={{vol:.2f}} err={{err*100:.4f}}% BRepCheck=OK")
    print("=== FREECAD STEP AP214 ROUND-TRIP CHECK PASSED ===")
except BaseException as exc:
    traceback.print_exc()
    sys.stderr.flush()
    sys.stdout.flush()
    os._exit(1)
"""
            )

        print("=== Running FreeCAD AP214 STEP Round-Trip & BRepCheck Verification ===")
        proc = subprocess.run([freecad_bin, fc_script], capture_output=True, text=True)
        print(proc.stdout.strip())
        if proc.returncode != 0 or "FREECAD STEP AP214 ROUND-TRIP CHECK PASSED" not in proc.stdout:
            if proc.stderr:
                print(proc.stderr.strip(), file=sys.stderr)
            sys.exit(proc.returncode if proc.returncode != 0 else 1)


if __name__ == "__main__":
    generate_and_verify()
