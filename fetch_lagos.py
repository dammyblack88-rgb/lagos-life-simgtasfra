import argparse
import json
import math
import os
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import geopandas as gpd
import networkx as nx
import osmnx as ox
import pandas as pd
import requests
from shapely.affinity import scale
from shapely.geometry import Point, box


ROOT = Path(__file__).resolve().parent
PACKS_DIR = ROOT / "map_packs"
GAME_MAP_DIR = ROOT / "build" / "assets" / "map-data"

DISTRICTS = {
    "oshodi": {
        "bbox": (6.545, 3.335, 6.565, 3.360),
        "center": {"latitude": 6.5568, "longitude": 3.3488},
    },
    "maryland": {
        "bbox": (6.571, 3.362, 6.582, 3.375),
        "center": {"latitude": 6.5712865, "longitude": 3.3645255},
    },
    "surulere": {
        "bbox": (6.485, 3.340, 6.515, 3.370),
        "center": {"latitude": 6.4972, "longitude": 3.3614},
    },
    "third_mainland_bridge": {
        "center": {"latitude": 6.4955, "longitude": 3.3985},
        "radius_meters": 2500,
        "allow_empty_buildings": True,
    },
}

ROAD_GEOMETRIES = {"LineString", "MultiLineString"}
BUILDING_GEOMETRIES = {"Polygon", "MultiPolygon"}
OSM_TAGS = {"highway": True, "building": True}
DRIVE_HIGHWAYS = {
    "living_street",
    "motorway",
    "motorway_link",
    "primary",
    "primary_link",
    "residential",
    "road",
    "secondary",
    "secondary_link",
    "tertiary",
    "tertiary_link",
    "trunk",
    "trunk_link",
    "unclassified",
}
NON_DRIVING_SERVICES = {"alley", "driveway", "emergency_access", "parking", "parking_aisle", "private"}
OSM_MAP_API = "https://api.openstreetmap.org/api/0.6/map"
USER_AGENT = "LagosOpenWorld/1.0 (offline map pack builder)"
MAX_SPLIT_DEPTH = 5
OVERPASS_RETRIES = 2
OVERPASS_INITIAL_DELAY_SECONDS = 3
RUNTIME_MAP_SCHEMA_VERSION = 2


def district_area(config: dict[str, Any]) -> tuple[tuple[float, float, float, float], Any]:
    if "bbox" in config:
        south, west, north, east = config["bbox"]
        return (west, south, east, north), box(west, south, east, north)

    center = config["center"]
    radius = config["radius_meters"]
    latitude = center["latitude"]
    longitude = center["longitude"]
    latitude_delta = radius / 111320
    longitude_delta = radius / (111320 * math.cos(math.radians(latitude)))
    bounds = (
        longitude - longitude_delta,
        latitude - latitude_delta,
        longitude + longitude_delta,
        latitude + latitude_delta,
    )
    circle = scale(
        Point(longitude, latitude).buffer(1, quad_segs=32),
        xfact=longitude_delta,
        yfact=latitude_delta,
        origin=(longitude, latitude),
    )
    return bounds, circle


def split_bounds(bounds: tuple[float, float, float, float]) -> list[tuple[float, float, float, float]]:
    west, south, east, north = bounds
    middle_lon = (west + east) / 2
    middle_lat = (south + north) / 2
    return [
        (west, south, middle_lon, middle_lat),
        (middle_lon, south, east, middle_lat),
        (west, middle_lat, middle_lon, north),
        (middle_lon, middle_lat, east, north),
    ]


def has_tag(value: Any) -> bool:
    return isinstance(value, str) and value.strip().casefold() not in {"", "no", "false"}


def tag_value(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, (list, tuple)):
        return ";".join(str(item) for item in value)
    if isinstance(value, float) and math.isnan(value):
        return None
    try:
        if pd.isna(value):
            return None
    except (TypeError, ValueError):
        pass
    return str(value)


def geometry_parts(geometry: Any, layer: str) -> list[list[tuple[float, float]]]:
    if layer == "bus_stops":
        return []
    if layer == "roads":
        parts = [geometry] if geometry.geom_type == "LineString" else geometry.geoms
        return [
            [(float(lon), float(lat)) for lon, lat in part.coords]
            for part in parts
            if len(part.coords) >= 2
        ]

    polygons = [geometry] if geometry.geom_type == "Polygon" else geometry.geoms
    return [
        [(float(lon), float(lat)) for lon, lat in polygon.exterior.coords]
        for polygon in polygons
        if len(polygon.exterior.coords) >= 4
    ]


class OverpassUnavailableError(RuntimeError):
    pass


def parse_osm_xml(
    xml_data: bytes,
    district: str,
    polygon: Any,
) -> tuple[Any, nx.MultiDiGraph]:
    with tempfile.TemporaryDirectory(prefix="lagos-osm-") as directory:
        source = Path(directory) / f"{district}.osm"
        source.write_bytes(xml_data)
        features = ox.features_from_xml(source, polygon=polygon, tags=OSM_TAGS)
        graph = ox.graph_from_xml(source, bidirectional=False, simplify=False, retain_all=True)
    graph = filter_drive_graph(graph)
    graph = ox.truncate.truncate_graph_polygon(graph, polygon, truncate_by_edge=True)
    return features, graph


def filter_drive_graph(graph: nx.MultiDiGraph) -> nx.MultiDiGraph:
    for start, end, key, data in list(graph.edges(keys=True, data=True)):
        highway = data.get("highway")
        highway_values = highway if isinstance(highway, (list, tuple, set)) else [highway]
        if not any(value in DRIVE_HIGHWAYS for value in highway_values):
            graph.remove_edge(start, end, key)
            continue

        service = data.get("service")
        service_values = service if isinstance(service, (list, tuple, set)) else [service]
        access_values = []
        for value in (data.get("access"), data.get("motor_vehicle"), data.get("motorcar")):
            access_values.extend(value if isinstance(value, (list, tuple, set)) else [value])
        if (
            data.get("area") == "yes"
            or any(value in {"no", "private"} for value in access_values)
            or any(value in NON_DRIVING_SERVICES for value in service_values)
        ):
            graph.remove_edge(start, end, key)

    graph.remove_nodes_from(list(nx.isolates(graph)))
    return graph


def overpass_interpreter_url() -> str:
    base_url = ox.settings.overpass_url.rstrip("/")
    if not base_url.endswith("/api"):
        base_url += "/api"
    return base_url + "/interpreter"


def download_overpass_xml(
    district: str,
    bounds: tuple[float, float, float, float],
) -> bytes:
    west, south, east, north = bounds
    bbox = f"{south},{west},{north},{east}"
    filters = [
        f'way["highway"]({bbox});',
        f'relation["highway"]({bbox});',
        f'way["building"]({bbox});',
        f'relation["building"]({bbox});',
        f'node["highway"="bus_stop"]({bbox});',
    ]
    query = '[out:xml][timeout:90];(' + "".join(filters) + ');(._;>;);out body;'
    transient_statuses = {429, 502, 503, 504}
    last_error = "no response"

    for attempt in range(OVERPASS_RETRIES + 1):
        try:
            response = requests.post(
                overpass_interpreter_url(),
                data={"data": query},
                headers={"User-Agent": USER_AGENT},
                timeout=120,
            )
            if response.ok:
                return response.content
            last_error = f"HTTP {response.status_code}: {response.text[:200].strip()}"
            if response.status_code not in transient_statuses:
                break
        except requests.RequestException as error:
            last_error = str(error)

        if attempt < OVERPASS_RETRIES:
            delay = OVERPASS_INITIAL_DELAY_SECONDS * (2 ** attempt)
            print(f"{district}: Overpass retry {attempt + 1}/{OVERPASS_RETRIES} in {delay}s ({last_error}).")
            time.sleep(delay)

    raise OverpassUnavailableError(f"{district}: Overpass failed after retries: {last_error}")


def fetch_osm_features_rest(
    district: str,
    bounds: tuple[float, float, float, float],
    polygon: Any,
    depth: int = 0,
) -> tuple[Any, nx.MultiDiGraph, str]:
    try:
        response = requests.get(
            OSM_MAP_API,
            params={"bbox": ",".join(str(value) for value in bounds)},
            headers={"User-Agent": USER_AGENT},
            timeout=180,
        )
    except requests.RequestException as error:
        raise RuntimeError(f"{district}: OpenStreetMap download failed: {error}") from error

    if response.status_code == 400 and "too many nodes" in response.text.casefold():
        if depth >= MAX_SPLIT_DEPTH:
            raise RuntimeError(f"{district}: OSM API node limit persists after {depth} bbox splits.")
        print(f"{district}: OSM API node limit hit; splitting bbox to smaller requests.")
        parts = []
        for sub_bounds in split_bounds(bounds):
            sub_polygon = polygon.intersection(box(*sub_bounds))
            if not sub_polygon.is_empty:
                parts.append(fetch_osm_features_rest(
                    district,
                    sub_bounds,
                    sub_polygon,
                    depth + 1,
                ))
            time.sleep(1)
        combined_features = gpd.GeoDataFrame(
            pd.concat([part[0] for part in parts]),
            geometry="geometry",
            crs=parts[0][0].crs,
        )
        combined_graph = nx.compose_all([part[1] for part in parts])
        return (
            combined_features[~combined_features.index.duplicated(keep="first")],
            combined_graph,
            "openstreetmap-api",
        )

    if not response.ok:
        detail = response.text[:300].replace("\n", " ")
        raise RuntimeError(
            f"{district}: OpenStreetMap returned HTTP {response.status_code}: {detail}"
        )
    features, graph = parse_osm_xml(response.content, district, polygon)
    return features, graph, "openstreetmap-api"


def fetch_osm_features(
    district: str,
    bounds: tuple[float, float, float, float],
    polygon: Any,
) -> tuple[Any, nx.MultiDiGraph, str]:
    try:
        xml_data = download_overpass_xml(district, bounds)
        features, graph = parse_osm_xml(xml_data, district, polygon)
        if not features.empty:
            return features, graph, "openstreetmap-overpass"
        raise OverpassUnavailableError(f"{district}: Overpass returned no matching features.")
    except OverpassUnavailableError as error:
        print(f"{error}; trying the bounded OpenStreetMap map API.")
        return fetch_osm_features_rest(district, bounds, polygon)


def fetch_district(district: str, config: dict[str, Any]) -> dict[str, Any]:
    bounds, polygon = district_area(config)
    print(f"{district}: downloading OSM data for bounds {bounds}...")
    features, graph, source = fetch_osm_features(district, bounds, polygon)

    if features.empty:
        raise RuntimeError(f"{district}: OpenStreetMap returned no features for the requested bounds.")
    if features.crs is None:
        raise RuntimeError(f"{district}: OSMnx returned features without a coordinate reference system.")
    if features.crs.to_epsg() != 4326:
        features = features.to_crs("EPSG:4326")

    geometry_types = features.geometry.geom_type
    road_tags = (
        features["highway"].map(has_tag)
        if "highway" in features.columns
        else pd.Series(False, index=features.index)
    )
    building_tags = (
        features["building"].map(has_tag)
        if "building" in features.columns
        else pd.Series(False, index=features.index)
    )
    bus_stop_tags = (
        features["highway"].map(
            lambda value: value == "bus_stop" or
            isinstance(value, (list, tuple, set)) and "bus_stop" in value
        )
        if "highway" in features.columns
        else pd.Series(False, index=features.index)
    )
    roads = road_tags & geometry_types.isin(ROAD_GEOMETRIES)
    buildings = building_tags & geometry_types.isin(BUILDING_GEOMETRIES)
    bus_stops = bus_stop_tags & geometry_types.eq("Point")

    road_count = int(roads.sum())
    building_count = int(buildings.sum())
    bus_stop_count = int(bus_stops.sum())
    if road_count == 0:
        raise RuntimeError(f"{district}: no road line features were found in the OSM response.")
    if building_count == 0 and not config.get("allow_empty_buildings", False):
        raise RuntimeError(f"{district}: no building footprints were found in the OSM response.")
    if graph.number_of_edges() == 0:
        raise RuntimeError(f"{district}: OSMnx returned no road graph edges.")

    selected_mask = roads | buildings | bus_stops
    selected = features[selected_mask].copy()
    selected["map_layer"] = [
        "roads" if roads.loc[index] else
        "buildings" if buildings.loc[index] else
        "bus_stops"
        for index in selected.index
    ]
    records = selected.reset_index()
    if "element" not in records.columns or "id" not in records.columns:
        raise RuntimeError(f"{district}: OSMnx returned features without OSM element identifiers.")

    geojson = json.loads(records.to_json(drop_id=True, na="null"))
    geojson.update({
        "name": district,
        "data_source": "osm_verified",
        "attribution": "© OpenStreetMap contributors",
        "license": "ODbL-1.0",
        "bbox": list(bounds),
    })
    if "radius_meters" in config:
        geojson["radius_meters"] = config["radius_meters"]

    runtime_elements = []
    excluded_columns = {"geometry", "element", "id", "map_layer"}
    for _, row in records.iterrows():
        layer = row["map_layer"]
        tags = {
            key: value
            for key, raw_value in row.items()
            if key not in excluded_columns
            and (value := tag_value(raw_value)) is not None
        }
        if layer == "bus_stops":
            if row.geometry.geom_type != "Point":
                continue
            runtime_elements.append({
                "type": str(row["element"]),
                "id": int(row["id"]),
                "tags": tags,
                "lat": float(row.geometry.y),
                "lon": float(row.geometry.x),
            })
            continue
        for coordinates in geometry_parts(row.geometry, layer):
            runtime_elements.append({
                "type": str(row["element"]),
                "id": int(row["id"]),
                "tags": tags,
                "geometry": [
                    {"lat": lat, "lon": lon}
                    for lon, lat in coordinates
                ],
            })

    graph_nodes, graph_edges = ox.graph_to_gdfs(graph, nodes=True, edges=True)
    node_collection = json.loads(
        graph_nodes.reset_index().to_json(drop_id=True, na="null")
    )
    edge_collection = json.loads(
        graph_edges.reset_index().to_json(drop_id=True, na="null")
    )
    edge_collection.update({
        "district": district,
        "data_source": "osm_verified",
        "attribution": "© OpenStreetMap contributors",
        "license": "ODbL-1.0",
    })
    road_graph = {
        "data_source": "osm_verified",
        "attribution": "© OpenStreetMap contributors",
        "license": "ODbL-1.0",
        "graph_type": "NetworkX MultiDiGraph",
        "network_type": "drive",
        "nodes": node_collection["features"],
        "edges": edge_collection["features"],
    }

    return {
        "geojson": geojson,
        "road_graph": road_graph,
        "road_edges": edge_collection,
        "runtime_map": {
            "district": district,
            "center": config["center"],
            "source": source,
            "attribution": "© OpenStreetMap contributors",
            "license": "Open Database License (ODbL) 1.0",
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "radiusMeters": config.get("radius_meters"),
            "schemaVersion": RUNTIME_MAP_SCHEMA_VERSION,
            "elements": runtime_elements,
        },
        "road_count": road_count,
        "building_count": building_count,
        "bus_stop_count": bus_stop_count,
        "graph_node_count": len(graph_nodes),
        "graph_edge_count": len(graph_edges),
    }


def write_json(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_suffix(path.suffix + ".tmp")
    try:
        temporary_path.write_text(
            json.dumps(data, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        os.replace(temporary_path, path)
    finally:
        if temporary_path.exists():
            temporary_path.unlink()


def new_manifest() -> dict[str, Any]:
    return {
        "data_source": "osm_verified",
        "attribution": "© OpenStreetMap contributors",
        "license": "Open Database License (ODbL) 1.0",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "bbox_order": "south,west,north,east",
        "districts": {},
    }


def load_manifest() -> dict[str, Any]:
    path = PACKS_DIR / "manifest.json"
    if not path.exists():
        return new_manifest()
    manifest = json.loads(path.read_text(encoding="utf-8"))
    if manifest.get("data_source") != "osm_verified" or not isinstance(manifest.get("districts"), dict):
        raise RuntimeError(f"{path} is not a valid verified OSM map-pack manifest.")
    return manifest


def has_valid_verified_pack(
    district: str,
    config: dict[str, Any],
    manifest: dict[str, Any],
    force: bool,
) -> bool:
    if force:
        return False
    entry = manifest["districts"].get(district)
    if not isinstance(entry, dict):
        return False

    bounds, _ = district_area(config)
    if entry.get("bbox_west_south_east_north") != list(bounds):
        return False
    if entry.get("graph_network_type") != "drive":
        return False
    if config.get("radius_meters") != entry.get("radius_meters"):
        return False
    relative_paths = [
        entry.get("geojson"),
        entry.get("game_map"),
        entry.get("road_graph_json"),
        entry.get("road_edges_geojson"),
    ]
    if not all(isinstance(path, str) and path for path in relative_paths):
        return False
    paths = [
        ROOT / relative_paths[0],
        ROOT / relative_paths[1],
        ROOT / relative_paths[2],
        ROOT / relative_paths[3],
    ]
    runtime_graph_path = GAME_MAP_DIR / district / "road_graph.json"
    if not all(path.is_file() for path in paths) or not runtime_graph_path.is_file():
        return False

    try:
        geojson = json.loads(paths[0].read_text(encoding="utf-8"))
        runtime_map = json.loads(paths[1].read_text(encoding="utf-8"))
        graph_data = json.loads(paths[2].read_text(encoding="utf-8"))
        road_edges = json.loads(paths[3].read_text(encoding="utf-8"))
        runtime_graph = json.loads(runtime_graph_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    if not all(isinstance(data, dict) for data in (geojson, runtime_map, graph_data, road_edges, runtime_graph)):
        return False
    return (
        geojson.get("type") == "FeatureCollection"
        and geojson.get("name") == district
        and geojson.get("data_source") == "osm_verified"
        and bool(geojson.get("features"))
        and runtime_map.get("district") == district
        and runtime_map.get("source", "").startswith("openstreetmap-")
        and runtime_map.get("schemaVersion") == RUNTIME_MAP_SCHEMA_VERSION
        and bool(runtime_map.get("elements"))
        and graph_data.get("data_source") == "osm_verified"
        and graph_data.get("network_type") == "drive"
        and bool(graph_data.get("nodes"))
        and bool(graph_data.get("edges"))
        and runtime_graph == graph_data
        and road_edges.get("type") == "FeatureCollection"
        and road_edges.get("data_source") == "osm_verified"
        and bool(road_edges.get("features"))
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Download verified OSM map packs for Lagos districts.")
    parser.add_argument("--force", action="store_true", help="Refresh packs even if verified files already exist.")
    args = parser.parse_args()

    ox.settings.log_console = True
    ox.settings.overpass_url = os.environ.get("OSMNX_OVERPASS_URL", "https://overpass-api.de")
    ox.settings.useful_tags_way = list(dict.fromkeys(
        [*ox.settings.useful_tags_way, "motor_vehicle", "motorcar"]
    ))
    manifest = load_manifest()

    for district, config in DISTRICTS.items():
        runtime_graph_path = GAME_MAP_DIR / district / "road_graph.json"
        if has_valid_verified_pack(district, config, manifest, args.force):
            entry = manifest["districts"][district]
            runtime_graph_relative = runtime_graph_path.relative_to(ROOT).as_posix()
            if entry.get("game_road_graph") != runtime_graph_relative:
                entry["game_road_graph"] = runtime_graph_relative
                manifest["generated_at"] = datetime.now(timezone.utc).isoformat()
                write_json(PACKS_DIR / "manifest.json", manifest)
            print(f"{district}: verified map pack already installed; skipping.")
            continue

        result = fetch_district(district, config)
        geojson_path = PACKS_DIR / f"{district}.geojson"
        graph_path = PACKS_DIR / f"{district}.road_graph.json"
        edges_path = PACKS_DIR / f"{district}.roads.geojson"
        runtime_path = GAME_MAP_DIR / district / "map.json"
        write_json(geojson_path, result["geojson"])
        write_json(graph_path, result["road_graph"])
        write_json(edges_path, result["road_edges"])
        write_json(runtime_path, result["runtime_map"])
        write_json(runtime_graph_path, result["road_graph"])
        manifest["districts"][district] = {
            "bbox_west_south_east_north": list(district_area(config)[0]),
            "bbox_input_south_west_north_east": list(config["bbox"]) if "bbox" in config else None,
            "center": config["center"],
            "radius_meters": config.get("radius_meters"),
            "geojson": geojson_path.relative_to(ROOT).as_posix(),
            "game_map": runtime_path.relative_to(ROOT).as_posix(),
            "game_road_graph": runtime_graph_path.relative_to(ROOT).as_posix(),
            "road_graph_json": graph_path.relative_to(ROOT).as_posix(),
            "road_edges_geojson": edges_path.relative_to(ROOT).as_posix(),
            "graph_network_type": "drive",
            "road_features": result["road_count"],
            "building_footprints": result["building_count"],
            "bus_stop_nodes": result["bus_stop_count"],
            "graph_nodes": result["graph_node_count"],
            "graph_edges": result["graph_edge_count"],
        }
        manifest["generated_at"] = datetime.now(timezone.utc).isoformat()
        write_json(PACKS_DIR / "manifest.json", manifest)
        print(
            f"{district}: saved {result['road_count']} road features, "
            f"{result['building_count']} building footprints, and "
            f"{result['bus_stop_count']} bus stops; graph has "
            f"{result['graph_node_count']} nodes and {result['graph_edge_count']} edges."
        )
        time.sleep(3)

    print(f"OSM GeoJSON packs and manifest saved in {PACKS_DIR}.")
    print(f"Game-ready offline map data and road graphs saved in {GAME_MAP_DIR}.")


if __name__ == "__main__":
    main()
