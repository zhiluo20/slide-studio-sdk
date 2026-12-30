import base64
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python"))
import slidestudio_sdk as sdk


def main():
    source = Path(sys.argv[1])
    data = source.read_bytes()
    if source.suffix == ".json" and sys.argv[2] == "--chart-matrix":
        operations = []
        for case in json.loads(data):
            chart = sdk.create_chart_asset("Matrix", case["chartData"])
            restored = sdk.unpack_asset(sdk.pack_asset(chart))[1]
            if restored["chartData"] != case["chartData"]:
                raise ValueError("Python chart round trip changed the native worksheet")
            if "effectiveFinish" in case:
                design = restored["chartData"]["worksheet"]["design"]
                if sdk.effective_glass_finish(design) != case["effectiveFinish"]:
                    raise ValueError("Glass finish resolution differs between JavaScript and Python")
            operations.append(sdk.to_native_operation(restored, case["slide"], **case["frame"]))
        print(json.dumps(operations, allow_nan=False))
        return
    if source.suffix == ".sldasset":
        manifest, asset = sdk.unpack_asset(data)
        if sys.argv[2] == "--asset-pair":
            returned_manifest, returned = sdk.unpack_asset(Path(sys.argv[3]).read_bytes())
            packages = []
            for header, value in ((manifest, asset), (returned_manifest, returned)):
                packed = sdk.pack_asset(value)
                if sdk.unpack_asset(packed)[1] != value:
                    raise ValueError("Python re-pack changed the asset")
                packages.append({
                    "digest": header["assetSHA256"],
                    "archive": base64.b64encode(packed).decode("ascii"),
                    "report": sdk.native_operation_report(value, "page"),
                })
            print(json.dumps({"packages": packages, "diff": sdk.compare_assets(asset, returned)},
                             ensure_ascii=False, allow_nan=False))
            return
        if sys.argv[2] == "--operation":
            frame = json.loads(sys.argv[4])
            print(json.dumps(sdk.to_native_operation(asset, sys.argv[3], **frame), allow_nan=False))
            return
        if sys.argv[2] == "--chart-edit":
            changes = json.loads(sys.argv[5])
            operation = sdk.to_native_chart_edit(asset, sys.argv[3], sys.argv[4], **changes)
            print(json.dumps(operation, allow_nan=False))
            return
        if len(sys.argv) == 5 and sys.argv[3] == "--chart-cells":
            sdk.set_chart_cells(asset, json.loads(sys.argv[4]))
        result = sdk.pack_asset(asset)
    elif source.suffix == ".sld":
        manifest, document = sdk.unpack_sld(data)
        if sdk.resolve_format_version(document) != manifest["formatVersion"]:
            raise ValueError("The two SDKs did not choose the same minimum native version")
        result = sdk.pack_sld(document)
    else:
        raise ValueError("Expected an exchange package")
    with Path(sys.argv[2]).open("xb") as target:
        target.write(result)


if __name__ == "__main__":
    main()
