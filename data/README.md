# Public family-tree dataset

Sanitized extract of research notes in `../people.md` and photographs in `../photos/`, prepared for a public family-tree website. Living people are hidden.

Generated 29 November 2026, afternoon, America/New_York.

## Counts

- People in `people.json`: **137** (105 named / deceased or historical; 32 living stubs)
- Facts on named people: **277**
- Photo files copied into `photos/`: **30** (after resizing)
- Photo assignments on person records (a shared stone may appear on more than one person): **56**
- Family-story entries in `stories.json`: **4**
- Photo files excluded: **6**

## Schema

### `people.json`

An array of person objects.

**Named people** (deceased, or born well before about 1930 with no death found and treated as historical) have:

- `id` — stable slug
- `name` — preferred display name
- `alt_spellings` — other forms found in records (optional)
- `sex` — `M` or `F` when known (optional)
- `birth`, `death` — objects with `date` (ISO when exact, otherwise a year or year-month), `place`, `precision` (`day`, `month`, `year`, `about`), and sometimes a `note` on conflicts
- `parents`, `spouses`, `children` — arrays of person `id`s
- `short_bio`
- `facts[]` — each with `text`, `confidence` (`CONFIRMED`, `CONFIRMED-BY-OBITUARY`, `PROBABLE`, `FAMILY-REPORTED`, `TREE-REPORTED`, or `GUESS`), and `sources[]` of `{title, url}`
- `photos[]` — each with `filename` (in `photos/`), `caption`, and `source_url`
- `living` — always `false` on these records

Confidence labels follow the research notes. CONFIRMED (record), CONFIRMED (index), CONFIRMED (photograph), and published county histories or directories actually read are `CONFIRMED`. Since the 24 December 2026 round, `CONFIRMED-BY-OBITUARY` (a newspaper obituary) and `PROBABLE` are kept as their own labels instead of being collapsed. Find a Grave memorial text without a supporting photograph or certificate, FamilySearch user trees, WikiTree, and similar compiled pages are `TREE-REPORTED`. Family oral reports are `FAMILY-REPORTED`. Inferences, possible matches, and unverified identifications are `GUESS`.

**Living people** have only `{id, name: "Living", living: true, parents?, spouses?, children?}`. No given names, dates, places, photos, facts, or records.

Living `id`s are opaque (`living-001`, `living-002`, …) and do not encode given names. Direct-line and close collateral living people who appear as children or spouses of named people are included so the tree is not silently missing a generation; they are not otherwise identified.

### `stories.json`

The Stories page holds short life stories written from the records.

### `photos/`

Allowed photographs, copied from `../photos/` and resized so the long side is at most 1600 pixels. Headstone photographs are Find a Grave contributor images; index screenshots are FamilySearch or memorial-page captures. Do not republish without checking Find a Grave, funeral-home, and parish terms.

## Exclusions

### Living people (included only as stubs)

Anyone born after about 1930 with no known death is treated as living, including the site owner’s generation, that generation’s parents, siblings, and spouses, a child of Emery and Eileen Ralston who appears in mid-century censuses with no death found, siblings of James Andrew Gusack who appear in 1940/1950 census indexes with no deaths found, other children of Joseph and Mabel Schaefer besides the three with documented deaths, and the six children of William J. and Betty Gillum Barrett mentioned only as a count in a 2009 tribute. Given names and dates for those people are omitted throughout this folder.

A deceased niece named in a 2024 obituary is included under her own name, with no parent link, so that a living parent is not identified.

### Photo files excluded

- `1950_census_andrew-gusack-household_grand-rapids_familysearch-index.png` — 1950 census index of the Andrew Gusack household names siblings of James Andrew Gusack who are treated as living (no deaths found).
- `1950_census_brooklyn-ed-24-1277-sheet6_emery-eileen-john-j-ralston_442-86th-st.jpg` — Full 1950 census schedule names a child of Emery and Eileen who is treated as living (no death found).
- `1950_census_brooklyn-ed-24-1277-sheet6_ralston-mcauliffe-household-crop.jpg` — Crop of the same 1950 schedule; still names that child.
- `1950_census_emery-ralston-household_familysearch-screenshot.png` — FamilySearch screenshot of the same 1950 household; names that child.
- `1950_census_joseph-schaefer-household_hampton-twp-bay-mi_familysearch-index.png` was on this excluded list earlier, but the saved screenshot shows only Lila and her father Joseph, with no siblings, so it is now on the site. The copy on the site has the top browser bar removed.
- A 1980 marriage-index screenshot (original filename contains PRIVATE and living) — The file names living people and documents their marriage.

### Records and text excluded

- Every file with `PRIVATE` or `living` in its name.
- The 1980 Virginia marriage record of two living people (and any fact text that would name them or give that date and place).
- Survivor lists from recent obituaries that name living children, siblings, or spouses. Those obituaries are still cited as sources for the *deceased* person’s own dates, parents, career, or burial, but the public fact text does not repeat the living names.
- Census and index images that list living (or treated-as-living) household members, even when they also list deceased people.
- Occupation, residence, and other details that exist only for a living person.

## Data problems and open conflicts

These are recorded, not forced into one story:

- **John J. Ralston Sr., middle name:** Social Security NUMIDENT says Jefferson; the 1956 Virginia marriage certificate and his son’s 2024 obituary say Joseph. Stones and censuses say John J. Neither form is silently preferred.
- **Emery Ellsworth Ralston, birth year:** WWII draft card and SSDI support 29 July 1901; the McAuliffe monument says 1900; the 1950 census age 50 would point to about 1899–1900.
- **Emery, birthplace:** draft card and 1930 census say West Virginia (Douglas on the card); 1940 and 1950 censuses say Virginia.
- **Emery, address:** 442 85th Street, Brooklyn, on the 1942 draft card and in the 1940 census, versus 442 86th Street in 1950 (one block apart; may be a move or a recording error).
- **Eileen, middle initial:** 1910 census and some memorial titles use L; the stone and the 1950 census use M.
- **Cora Emerson Ralston:** 1920 census lists Jefferson as widowed; her West Virginia death record is 2 September 1927; the 1936 obituary implied about 1928. Possibly separated; not proved. The death certificate’s birth year 1878 is outweighed by the 20 October 1876 birth register.
- **Jefferson L. Ralston, birth year:** the 1936 newspaper gave 1879; the memorial says 1870 is correct; the 1920 census age supports about 1870–71. The 24 December 1936 obituary says he was found dead “last Friday morning”, which gives Friday 18 December 1936 (computed; matches the memorial/tree date).
- **Cynthia Gast vs. Case:** Sophia’s 1942 death certificate uses Case; Cynthia’s 1908 stone uses Gast. Treated as spelling variants of one woman.
- **Rudolph Rautenberg Tackman, birthplace and surname:** 1902 marriage and 1910 census say born Germany, surname Rautenberg; Find a Grave has said New York County, 27 May 1880, and links John J. Tackmann as father. The Tackman surname change is unexplained; a stepfather guess is flagged.
- **Andrew Adam Gusack, birth and death days:** delayed certificate 26 January 1906 vs. Find a Grave 24 January 1906; death 26 vs. 27 July 2002 in secondary sources. The marker has years only.
- **Andrew and Marie, burial places:** his marker is at Holy Cross Cemetery, Grand Rapids; her Find a Grave memorial places her at Grandville Cemetery. Not reconciled.
- **George Sagadin, death place:** Wisconsin death and Saint Leo’s burial (2 July 1961) are the stronger cluster; an Illinois death index naming wife Mary Nemer was not discarded.
- **Mary on the Pound stone** is the second wife, Mary Kmetec (1887–1964), not Mary Nemeth. Mary Nemeth’s death was not found.
- **Michael Joseph Barrett, birth year in a parish article:** 1896 in a 2022 Basilica of Saint Mary article vs. confirmed 1898 on the stone, SSDI, Navy Registers, birth record, and death certificate.
- **Samuel Ralston and Eliza Hook, marriage date:** FamilySearch index 20 October 1840; user tree 22 October 1840; Morton 1841. The index date is used until a register image is read.
- **Thomas J. Ralston, Civil War service:** Morton’s listing of a Thomas J. Ralston, Co. E, 31st Virginia, is a probable identification, not proved by a compiled service or pension record.
- **Parents of Jefferson L. Ralston:** his father, Thomas Jefferson Ralston, is named in his 24 December 1936 obituary and in his sister Catherine’s 8 July 1937 obituary (CONFIRMED-BY-OBITUARY). His mother, Anna Elizabeth Kahl, is not named in either obituary and remains tree-reported.
- **Village “Kszyszuw,” Austria / Galicia**, on Andrew Gusack’s delayed birth certificate, is unidentified; a phonetic guess (Krzyżów) is flagged and is not a gazetteer match.
- **Elder Samuel Ralston, death:** Morton “about 1840” vs. WikiTree 8 August 1835; the WikiTree pension and 1811 marriage citations were not read.
- **Possible same-person overlaps not silently merged:** Mrs. Blanche Meyers (1936 obituary) may be Blanche Alice Ralston; the George and Rev. Samuel of that obituary may be the George Robert and Samuel H. of other records. Both members of each pair are kept, and some parent links may therefore over-count siblings.
- **Mary Frances vs. Emily** as the wife of Michael Schaefer Sr. is a flagged guess (Wiedyk / Wiedyke indexes).
- Several people have only a surname (the Rautenberg father; Doherty and Houghton as parents of Mary A. Doherty Barrett).

Other McAuliffe children who appear in the 1905/1910 censuses or on the family monument (for example Frank, Laura, Patrick, and others) were not all expanded into full person records. 1930 census children of George Sagadin other than Frank and Marie were not all expanded. Those omissions are scope limits, not evidence the people did not exist.

## Source file

This dataset is derived from research compiled in `../people.md` (through the 29 November 2026, 11:00 AM ET FamilySearch round 2) and `../photos/sources.md`. It does not replace those notes.

