import { useEffect, useState } from 'react';

/** Wikipedia article for each city, used to load a real photo at runtime. */
const ARTICLE: Record<string, string> = {
  Agra: 'Agra', Jaipur: 'Jaipur', Kochi: 'Kochi', Goa: 'Goa', Bhopal: 'Bhopal', Indore: 'Indore',
  Lucknow: 'Lucknow', Pune: 'Pune', Ahmedabad: 'Ahmedabad', Chandigarh: 'Chandigarh', Hyderabad: 'Hyderabad',
  Kolkata: 'Kolkata', Chennai: 'Chennai', Bengaluru: 'Bengaluru', Nagpur: 'Nagpur', Surat: 'Surat',
  Visakhapatnam: 'Visakhapatnam', Delhi: 'Delhi', Gurugram: 'Gurgaon', Mumbai: 'Mumbai',
};

export interface Photo {
  src: string;
  page: string; // Wikipedia page, which links to the photo's author and licence
}

const KEY = 'nbg-photos-v1';
const cache: Record<string, Photo | null> = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
})();
const pending: Record<string, Promise<Photo | null>> = {};

function load(city: string): Promise<Photo | null> {
  if (city in cache) return Promise.resolve(cache[city]);
  const title = ARTICLE[city];
  if (!title) return Promise.resolve(null);
  pending[city] ??= fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      const src: string | undefined = d?.thumbnail?.source;
      const photo = src ? { src, page: d.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${title}` } : null;
      cache[city] = photo;
      try {
        localStorage.setItem(KEY, JSON.stringify(cache));
      } catch {
        /* storage full: keep in memory */
      }
      return photo;
    })
    .catch(() => null);
  return pending[city];
}

export function useCityPhoto(city: string | null | undefined): Photo | null {
  const [photo, setPhoto] = useState<Photo | null>(city ? cache[city] ?? null : null);
  useEffect(() => {
    let live = true;
    if (!city) return setPhoto(null);
    load(city).then((p) => live && setPhoto(p));
    return () => {
      live = false;
    };
  }, [city]);
  return photo;
}

export const isCity = (name: string) => name in ARTICLE;
