const PEOPLE_URL = new URL("../data/people.json", import.meta.url);
const STORIES_URL = new URL("../data/stories.json", import.meta.url);

let pending = null;

async function fetchJson(url, label) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not load ${label} (${response.status}).`);
  }
  return response.json();
}

export async function loadDatabase() {
  if (!pending) {
    pending = Promise.all([
      fetchJson(PEOPLE_URL, "people.json"),
      fetchJson(STORIES_URL, "stories.json"),
    ])
      .then(([people, stories]) => buildDatabase(people, stories))
      .catch((error) => {
        pending = null;
        throw error;
      });
  }
  return pending;
}

function buildDatabase(people, stories) {
  if (!Array.isArray(people)) throw new Error("people.json should be a list of people.");
  if (!Array.isArray(stories)) throw new Error("stories.json should be a list of stories.");

  const byId = new Map();
  for (const person of people) {
    if (!person || typeof person.id !== "string") {
      throw new Error("Every person needs an id.");
    }
    if (byId.has(person.id)) throw new Error(`Duplicate person id ${person.id}.`);
    byId.set(person.id, person);
  }

  return {
    people,
    stories,
    byId,
    named: people.filter((person) => !person.living),
  };
}

export function relatives(person, field, db) {
  const ids = Array.isArray(person?.[field]) ? person[field] : [];
  return ids.map((id) => db.byId.get(id)).filter(Boolean);
}
