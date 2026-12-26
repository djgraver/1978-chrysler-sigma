"""fetches the road map for v14: every street around Hobart from the Overture Maps open dataset.

    pip install pyarrow
    python3 tools/overture.py segments.parquet

Overture (overturemaps.org) publishes a checked copy of the world's streets each month. What it adds over the raw
OpenStreetMap download used up to v13: every place where two roads really join is listed as a connector, every stretch
of bridge or tunnel carries its level, and one-way rules are stated per direction. Licence: ODbL (OpenStreetMap
contributors, Overture Maps Foundation).
"""
import sys
import pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.parquet as pq

RELEASE = '2026-12-16.0'
W, S, E, N = 146.957, -43.156, 147.701, -42.609
KEEP = ['id', 'names', 'subtype', 'class', 'subclass', 'connectors', 'road_flags', 'level_rules', 'width_rules', 'road_surface', 'speed_limits', 'access_restrictions', 'geometry']

if __name__ == '__main__':
    import os
    kw = dict(anonymous=True, region='us-west-2')
    if os.environ.get('HTTPS_PROXY'): kw['proxy_options'] = os.environ['HTTPS_PROXY']
    d = ds.dataset('overturemaps-us-west-2/release/%s/theme=transportation/type=segment/' % RELEASE, filesystem=fs.S3FileSystem(**kw), format='parquet')
    b = lambda k: ds.field('bbox', k)
    t = d.to_table(columns=KEEP, filter=(b('xmin') < E) & (b('xmax') > W) & (b('ymin') < N) & (b('ymax') > S) & (ds.field('subtype') == 'road'))
    pq.write_table(t, sys.argv[1]); print(t.num_rows, 'segments')
