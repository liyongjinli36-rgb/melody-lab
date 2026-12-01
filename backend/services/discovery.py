from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx

from backend.config import CACHE_DIR, get_runtime_settings

MB_HEADERS = {
    "User-Agent": "MelodyLab-UCUG2603/3.0 (https://github.com/liyongjinli36-rgb/melody-lab)",
    "Accept": "application/json",
}
SCHOLAR_HEADERS = {
    "User-Agent": "MelodyLab-UCUG2603/3.0 (mailto:research@melodylab.local)",
}
_LAST_MB_CALL = 0.0


def _mb_get(url: str, params: Dict[str, Any]) -> httpx.Response:
    """Rate-limited MusicBrainz GET honoring ~1 req/sec rule with 503/429 exponential backoff."""
    global _LAST_MB_CALL
    resp: Optional[httpx.Response] = None
    for attempt in range(3):
        wait = 1.25 - (time.monotonic() - _LAST_MB_CALL)
        if wait > 0:
            time.sleep(wait)
        _LAST_MB_CALL = time.monotonic()
        resp = httpx.get(url, params=params, headers=MB_HEADERS, timeout=14.0)
        if resp.status_code not in (429, 503):
            return resp
        time.sleep(1.6 + attempt * 1.4)
    return resp  # type: ignore[return-value]


def _clean_query_term(text: str) -> str:
    return re.sub(r"[\(\)\[\]\+\-_]+", " ", text or "").strip()


def search_musicbrainz_song(title: str, artist: str) -> Dict[str, Any]:
    """
    Queries the official MusicBrainz API v2 for recording matches, linked works,
    composers/lyricists, and adaptation/cover work relationships.
    Never claims songs are unrelated if not found in MusicBrainz.
    """
    q_title = _clean_query_term(title)
    q_artist = _clean_query_term(artist)
    if not q_title:
        return {"status": "skipped", "recordings": [], "works": [], "note": "Empty title."}

    query = f'recording:"{q_title}"'
    if q_artist and q_artist.lower() != "unknown artist":
        query += f' AND artist:"{q_artist}"'

    try:
        resp = _mb_get(
            "https://musicbrainz.org/ws/2/recording/",
            {"query": query, "fmt": "json", "limit": 5},
        )
        if resp.status_code != 200:
            return {"status": "unavailable", "recordings": [], "works": [], "note": f"MusicBrainz returned HTTP {resp.status_code}."}

        recs = resp.json().get("recordings", []) or []
        if not recs and q_artist:
            # Fallback: title-only search
            resp2 = _mb_get(
                "https://musicbrainz.org/ws/2/recording/",
                {"query": f'recording:"{q_title}"', "fmt": "json", "limit": 5},
            )
            if resp2.status_code == 200:
                recs = resp2.json().get("recordings", []) or []

        formatted_recs: List[Dict[str, Any]] = []
        work_ids: List[str] = []
        for r in recs[:3]:
            ac = ", ".join(a.get("name", "") for a in r.get("artist-credit", []) if isinstance(a, dict))
            releases = r.get("releases", []) or []
            rel_title = releases[0].get("title") if releases else ""
            rel_date = releases[0].get("date") if releases else ""
            mbid = r.get("id", "")
            formatted_recs.append(
                {
                    "mbid": mbid,
                    "title": r.get("title", ""),
                    "artist": ac,
                    "release": rel_title,
                    "date": rel_date,
                    "score": r.get("score", 0),
                    "url": f"https://musicbrainz.org/recording/{mbid}" if mbid else None,
                    "evidenceTier": "music_database_record",
                }
            )

        # Fetch work relations for the top recording match
        works_info: List[Dict[str, Any]] = []
        if formatted_recs and formatted_recs[0]["mbid"]:
            top_id = formatted_recs[0]["mbid"]
            r_det = _mb_get(
                f"https://musicbrainz.org/ws/2/recording/{top_id}",
                {"inc": "work-rels+artist-rels", "fmt": "json"},
            )
            if r_det.status_code == 200:
                for rel in r_det.json().get("relations", []) or []:
                    if rel.get("target-type") == "work" and rel.get("work"):
                        w = rel["work"]
                        w_id = w.get("id", "")
                        if w_id and w_id not in work_ids:
                            work_ids.append(w_id)

        for wid in work_ids[:2]:
            w_det = _mb_get(
                f"https://musicbrainz.org/ws/2/work/{wid}",
                {"inc": "artist-rels+work-rels+recording-rels", "fmt": "json"},
            )
            if w_det.status_code == 200:
                wj = w_det.json()
                creators = []
                related_works = []
                related_recordings = []
                for rel in wj.get("relations", []) or []:
                    ttype = rel.get("target-type")
                    rtype = rel.get("type", "")
                    if ttype == "artist" and rel.get("artist"):
                        creators.append({"role": rtype, "name": rel["artist"].get("name", "")})
                    elif ttype == "work" and rel.get("work"):
                        related_works.append(
                            {
                                "relation": rtype,
                                "title": rel["work"].get("title", ""),
                                "mbid": rel["work"].get("id", ""),
                                "url": f"https://musicbrainz.org/work/{rel['work'].get('id', '')}",
                            }
                        )
                    elif ttype == "recording" and rel.get("recording"):
                        rec = rel["recording"]
                        related_recordings.append(
                            {
                                "title": rec.get("title", ""),
                                "mbid": rec.get("id", ""),
                                "url": f"https://musicbrainz.org/recording/{rec.get('id', '')}",
                            }
                        )
                works_info.append(
                    {
                        "mbid": wid,
                        "title": wj.get("title", ""),
                        "url": f"https://musicbrainz.org/work/{wid}",
                        "creators": creators,
                        "relatedWorks": related_works[:8],
                        "relatedRecordings": related_recordings[:10],
                        "evidenceTier": "music_database_record",
                    }
                )

        status = "found" if formatted_recs else "not_found"
        note = (
            f"Found {len(formatted_recs)} MusicBrainz recording match(es) and {len(works_info)} linked musical work(s)."
            if formatted_recs
            else "No matching entry returned by MusicBrainz; absence from a database does not disprove a relationship."
        )
        return {"status": status, "recordings": formatted_recs, "works": works_info, "note": note}
    except Exception as exc:
        return {"status": "unavailable", "recordings": [], "works": [], "note": f"MusicBrainz lookup error: {exc}"}


def _reconstruct_openalex_abstract(inv_index: Optional[Dict[str, List[int]]]) -> str:
    if not inv_index or not isinstance(inv_index, dict):
        return ""
    pos_words: Dict[int, str] = {}
    for word, positions in inv_index.items():
        for pos in positions:
            pos_words[pos] = word
    words = [pos_words[i] for i in sorted(pos_words.keys())]
    return " ".join(words)[:450]


LANGUAGE_LABELS = {
    "en": "English",
    "zh-Hans": "Mandarin Chinese",
    "yue": "Cantonese",
    "ja": "Japanese",
    "ko": "Korean",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
    "it": "Italian",
    "pt": "Portuguese",
    "th": "Thai",
    "vi": "Vietnamese",
    "id": "Indonesian",
}


def _classify_paper(
    title: str,
    abstract: str,
    track_terms: List[str],
    has_doi: bool,
) -> Dict[str, Any]:
    blob = f"{title} {abstract}".lower()
    clean_terms = [t.lower().strip() for t in track_terms if t and len(t.strip()) >= 2 and t.lower().strip() != "unknown artist"]
    directly_mentions = any(t in blob for t in clean_terms)

    if directly_mentions:
        category = "direct_evidence"
    elif any(k in blob for k in ("melody", "harmony", "chord", "tonality", "pitch", "music analysis", "mir", "acoustic", "rhythm", "phonetic", "tone-melody", "syllable")):
        category = "musical_research"
    elif any(k in blob for k in ("industry", "copyright", "licensing", "record label", "market", "streaming", "broadcast", "distribution", "commercial")):
        category = "industry_context"
    elif any(k in blob for k in ("culture", "identity", "transnational", "localization", "popular music", "cover song", "adaptation", "translation", "authenticity")):
        category = "cultural_context"
    else:
        category = "related_reading"

    # Never mark a random paper with a DOI as verified adaptation evidence for current songs
    tier = "verified_historical_record" if (directly_mentions and has_doi) else "music_database_record"
    relevance_score = (6 if directly_mentions else 0) + (2 if has_doi else 0) + (1 if category != "related_reading" else 0)
    return {
        "category": category,
        "evidenceTier": tier,
        "sourceExists": True,
        "directlyMentionsTrack": directly_mentions,
        "providesGeneralContext": category in ("cultural_context", "industry_context", "musical_research"),
        "fullTextRead": False,
        "needsVerification": not directly_mentions,
        "relevanceScore": relevance_score,
    }


def search_academic_literature(
    queries: List[str],
    limit_per_source: int = 8,
    track_terms: Optional[List[str]] = None,
) -> List[Dict[str, Any]]:
    """
    Searches OpenAlex and Crossref APIs with dynamically generated queries for any uploaded tracks,
    deduplicates by DOI/title, and grades relevance honestly without conflating a DOI with direct proof.
    """
    papers: List[Dict[str, Any]] = []
    seen_keys: set[str] = set()
    terms = track_terms or []

    def _add_paper(p: Dict[str, Any]) -> None:
        doi_key = (p.get("doi") or "").lower().strip()
        title_key = re.sub(r"\W+", "", (p.get("title") or "").lower())
        key = doi_key or title_key
        if not key or key in seen_keys:
            return
        seen_keys.add(key)
        papers.append(p)

    # 1. OpenAlex
    for q in queries[:4]:
        try:
            r = httpx.get(
                "https://api.openalex.org/works",
                params={"search": q, "per-page": 4, "sort": "relevance_score:desc"},
                headers=SCHOLAR_HEADERS,
                timeout=12.0,
            )
            if r.status_code != 200:
                continue
            for w in r.json().get("results", []) or []:
                title = (w.get("title") or "").strip()
                if not title:
                    continue
                authors = [
                    a.get("author", {}).get("display_name", "")
                    for a in (w.get("authorships") or [])[:4]
                    if a.get("author")
                ]
                doi = (w.get("doi") or "").replace("https://doi.org/", "") or None
                oa = w.get("open_access") or {}
                venue = ((w.get("primary_location") or {}).get("source") or {}).get("display_name", "")
                abstract = _reconstruct_openalex_abstract(w.get("abstract_inverted_index"))
                grading = _classify_paper(title, abstract, terms, bool(doi))
                _add_paper(
                    {
                        "title": title,
                        "authors": [a for a in authors if a],
                        "year": w.get("publication_year"),
                        "venue": venue or "Academic Publication",
                        "doi": doi,
                        "url": oa.get("oa_url") or (f"https://doi.org/{doi}" if doi else w.get("id")),
                        "abstract": abstract,
                        "openAccess": bool(oa.get("is_oa")),
                        "source": "OpenAlex",
                        "queryMatched": q,
                        **grading,
                    }
                )
        except Exception:
            continue

    # 2. Crossref
    for q in queries[:3]:
        try:
            r = httpx.get(
                "https://api.crossref.org/works",
                params={"query": q, "rows": 4},
                headers=SCHOLAR_HEADERS,
                timeout=12.0,
            )
            if r.status_code != 200:
                continue
            for item in (r.json().get("message") or {}).get("items", []) or []:
                titles = item.get("title") or []
                title = titles[0].strip() if titles else ""
                if not title:
                    continue
                authors = []
                for a in (item.get("author") or [])[:4]:
                    name = f"{a.get('given', '')} {a.get('family', '')}".strip()
                    if name:
                        authors.append(name)
                issued = ((item.get("issued") or {}).get("date-parts") or [[None]])[0]
                year = issued[0] if issued else None
                doi = item.get("DOI") or None
                containers = item.get("container-title") or []
                venue = containers[0] if containers else "Crossref Record"
                abstract = re.sub(r"<[^>]+>", "", item.get("abstract") or "").strip()[:450]
                grading = _classify_paper(title, abstract, terms, bool(doi))
                _add_paper(
                    {
                        "title": title,
                        "authors": authors,
                        "year": year,
                        "venue": venue,
                        "doi": doi,
                        "url": item.get("URL") or (f"https://doi.org/{doi}" if doi else None),
                        "abstract": abstract,
                        "openAccess": False,
                        "source": "Crossref",
                        "queryMatched": q,
                        **grading,
                    }
                )
        except Exception:
            continue

    papers.sort(key=lambda p: (p.get("relevanceScore", 0), 1 if p.get("openAccess") else 0), reverse=True)
    return papers[: limit_per_source * 2]


def search_web_provider(queries: List[str]) -> Dict[str, Any]:
    """
    Unified optional Web Search interface (Tavily or Brave Search).
    Gracefully skips if no WEB_SEARCH_API_KEY is configured.
    """
    cfg = get_runtime_settings()
    provider = cfg.get("WEB_SEARCH_PROVIDER", "").lower().strip()
    api_key = cfg.get("WEB_SEARCH_API_KEY", "").strip()
    if not api_key or provider not in ("tavily", "brave"):
        return {
            "status": "not_configured",
            "provider": provider or "none",
            "results": [],
            "note": "Optional Web Search API not configured. MusicBrainz + OpenAlex + Crossref run independently.",
        }

    results: List[Dict[str, Any]] = []
    try:
        for q in queries[:2]:
            if provider == "tavily":
                r = httpx.post(
                    "https://api.tavily.com/search",
                    json={"api_key": api_key, "query": q, "max_results": 4},
                    timeout=15.0,
                )
                r.raise_for_status()
                for item in r.json().get("results", []):
                    results.append(
                        {
                            "title": item.get("title", ""),
                            "url": item.get("url", ""),
                            "snippet": (item.get("content") or "")[:320],
                            "source": "Tavily Web Search",
                            "evidenceTier": "unverified_hypothesis",
                        }
                    )
            elif provider == "brave":
                r = httpx.get(
                    "https://api.search.brave.com/res/v1/web/search",
                    params={"q": q, "count": 4},
                    headers={"X-Subscription-Token": api_key, "Accept": "application/json"},
                    timeout=15.0,
                )
                r.raise_for_status()
                for item in (r.json().get("web") or {}).get("results", []):
                    results.append(
                        {
                            "title": item.get("title", ""),
                            "url": item.get("url", ""),
                            "snippet": (item.get("description") or "")[:320],
                            "source": "Brave Search",
                            "evidenceTier": "unverified_hypothesis",
                        }
                    )
        return {"status": "ok", "provider": provider, "results": results, "note": f"Retrieved {len(results)} web sources via {provider}."}
    except Exception as exc:
        return {"status": "error", "provider": provider, "results": [], "note": f"Web search error: {exc}"}


def _build_dynamic_queries(
    track_a: Dict[str, Any],
    track_b: Optional[Dict[str, Any]],
    mb_a: Dict[str, Any],
    mb_b: Optional[Dict[str, Any]],
) -> tuple[List[str], List[str], List[str]]:
    """
    Generates music-agnostic academic & web search queries strictly from the active tracks'
    actual titles, artists, years, languages, and MusicBrainz composer/work links.
    Never injects Japanese/Cantopop terms unless the uploaded tracks involve them.
    """
    t_a = _clean_query_term(track_a.get("title", ""))
    a_a = _clean_query_term(track_a.get("artist", ""))
    if a_a.lower() == "unknown artist":
        a_a = ""
    t_b = _clean_query_term(track_b.get("title", "")) if track_b else ""
    a_b = _clean_query_term(track_b.get("artist", "")) if track_b else ""
    if a_b.lower() == "unknown artist":
        a_b = ""

    lang_a = track_a.get("language", "unknown")
    lang_b = track_b.get("language", "unknown") if track_b else "unknown"
    lang_names = [LANGUAGE_LABELS[c] for c in (lang_a, lang_b) if c in LANGUAGE_LABELS]

    creators: List[str] = []
    for mb in (mb_a, mb_b):
        for w in (mb or {}).get("works", []):
            for cr in w.get("creators", []):
                if cr.get("name"):
                    creators.append(cr["name"])

    scholar_queries: List[str] = []
    if t_a and t_b:
        scholar_queries.append(f'"{t_a}" "{t_b}" music cover adaptation'.strip())
    if t_a:
        scholar_queries.append(f"{t_a} {a_a} popular music analysis".strip())
    if t_b:
        scholar_queries.append(f"{t_b} {a_b} popular music analysis".strip())
    if creators:
        scholar_queries.append(f"{creators[0]} composer melody popular music")

    if len(set(lang_names)) >= 2:
        lang_pair_str = " ".join(dict.fromkeys(lang_names))
        scholar_queries.append(f"{lang_pair_str} cover song adaptation translation popular music")
    elif lang_a == "instrumental" or lang_b == "instrumental":
        scholar_queries.append("instrumental melody harmony structural alignment musicology")
    else:
        scholar_queries.append("cross-cultural cover song melody adaptation harmony musicology")

    web_queries: List[str] = []
    if t_a and t_b:
        web_queries.append(f'"{t_a}" "{t_b}" cover OR adaptation OR composer'.strip())
    if t_a:
        web_queries.append(f'"{t_a}" "{a_a}" {track_a.get("year", "")} composer release'.strip())
    if t_b:
        web_queries.append(f'"{t_b}" "{a_b}" {track_b.get("year", "")} composer release'.strip())

    track_terms = [x for x in (t_a, a_a, t_b, a_b, *creators) if x]
    # Deduplicate while preserving order
    scholar_queries = list(dict.fromkeys(q for q in scholar_queries if q))
    web_queries = list(dict.fromkeys(q for q in web_queries if q))
    return scholar_queries, web_queries, track_terms


def _build_genealogy_graph(
    track_a: Dict[str, Any],
    track_b: Optional[Dict[str, Any]],
    mb_a: Dict[str, Any],
    mb_b: Optional[Dict[str, Any]],
    shared_work_evidence: List[str],
) -> Dict[str, Any]:
    nodes: List[Dict[str, Any]] = []
    edges: List[Dict[str, Any]] = []
    seen_nodes: set[str] = set()

    def _add_node(nid: str, label: str, kind: str, url: Optional[str] = None, verified: bool = True) -> None:
        if nid in seen_nodes:
            return
        seen_nodes.add(nid)
        nodes.append({"id": nid, "label": label, "kind": kind, "url": url, "verified": verified})

    _add_node(f"trk:{track_a['trackId']}", f"Track A · {track_a['title']}", "track", verified=True)
    if track_b:
        _add_node(f"trk:{track_b['trackId']}", f"Track B · {track_b['title']}", "track", verified=True)

    for slot_id, mb in ((f"trk:{track_a['trackId']}", mb_a), (f"trk:{track_b['trackId']}" if track_b else None, mb_b)):
        if not slot_id or not mb:
            continue
        for w in mb.get("works", []):
            wid = f"work:{w['mbid']}"
            _add_node(wid, w.get("title", "Musical Work"), "work", url=w.get("url"), verified=True)
            edges.append({"source": slot_id, "target": wid, "relation": "recording_of_work", "verified": True})
            for cr in w.get("creators", [])[:4]:
                cid = f"artist:{cr.get('name', '').lower().replace(' ', '_')}"
                _add_node(cid, cr.get("name", ""), "creator", verified=True)
                edges.append({"source": wid, "target": cid, "relation": cr.get("role", "creator"), "verified": True})
            for rw in w.get("relatedWorks", [])[:4]:
                rwid = f"work:{rw['mbid']}"
                _add_node(rwid, rw.get("title", ""), "work", url=rw.get("url"), verified=True)
                edges.append({"source": wid, "target": rwid, "relation": rw.get("relation", "related_work"), "verified": True})

    if track_b and not shared_work_evidence:
        edges.append(
            {
                "source": f"trk:{track_a['trackId']}",
                "target": f"trk:{track_b['trackId']}",
                "relation": "unverified_acoustic_pair",
                "verified": False,
            }
        )

    return {"nodes": nodes, "edges": edges}


def run_discovery_for_tracks(
    track_a: Dict[str, Any],
    track_b: Optional[Dict[str, Any]] = None,
    force_refresh: bool = False,
) -> Dict[str, Any]:
    cache_key = f"{track_a.get('fileHash', track_a['trackId'])}_{track_b.get('fileHash', track_b['trackId']) if track_b else 'single'}"
    cache_path = CACHE_DIR / f"discovery_v4_{cache_key}.json"
    if cache_path.exists() and not force_refresh:
        cached = json.loads(cache_path.read_text(encoding="utf-8"))
        mb_c = cached.get("musicbrainz") or {}
        st_a = (mb_c.get("trackA") or {}).get("status")
        st_b = (mb_c.get("trackB") or {}).get("status") if track_b else "ok"
        if st_a != "unavailable" and st_b != "unavailable":
            return cached

    mb_a = search_musicbrainz_song(track_a["title"], track_a["artist"])
    mb_b = search_musicbrainz_song(track_b["title"], track_b["artist"]) if track_b else None

    # Check if both MusicBrainz records share a work MBID or related work link
    shared_work_evidence: List[str] = []
    if mb_a.get("works") and mb_b and mb_b.get("works"):
        ids_a = {w["mbid"] for w in mb_a["works"]}
        ids_b = {w["mbid"] for w in mb_b["works"]}
        rel_a = {rw["mbid"] for w in mb_a["works"] for rw in w.get("relatedWorks", [])}
        rel_b = {rw["mbid"] for w in mb_b["works"] for rw in w.get("relatedWorks", [])}
        if ids_a & ids_b:
            shared_work_evidence.append(f"Both recordings link to shared MusicBrainz Work ID(s): {', '.join(ids_a & ids_b)}")
        if (ids_a & rel_b) or (ids_b & rel_a):
            shared_work_evidence.append("MusicBrainz records a direct work adaptation/translation relation between the two works.")

    scholar_queries, web_queries, track_terms = _build_dynamic_queries(track_a, track_b, mb_a, mb_b)
    papers = search_academic_literature(scholar_queries, track_terms=track_terms)
    web_res = search_web_provider(web_queries)
    genealogy_graph = _build_genealogy_graph(track_a, track_b, mb_a, mb_b, shared_work_evidence)

    payload = {
        "musicbrainz": {
            "trackA": mb_a,
            "trackB": mb_b,
            "sharedWorkEvidence": shared_work_evidence,
        },
        "genealogyGraph": genealogy_graph,
        "academicPapers": papers,
        "webSearch": web_res,
        "queriesUsed": {"scholar": scholar_queries, "web": web_queries},
    }
    cache_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return payload
