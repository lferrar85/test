# For Louis to confirm before launch

Nothing below has been verified with Watts. Each item is either a decision only
the business can make, or a statement on the site that came from public
listings, industry norms or working assumptions.

## 1. Decisions needed

| # | Decision | Where it is used |
|---|----------|------------------|
| 1 | **Which inbox receives callback requests.** The old code pointed at `info@t-watts.com`; Watts' public contact page is reported to list `wattsgroup@wattsworks.co.uk` (not checked from this project). No address is in the code now: it is set in Netlify (see `README.md`, "Enquiry form"). | Netlify form notification |
| 2 | **Production domain.** Needed for canonical links, the sitemap, structured data and to switch indexing on. | `SITE_URL`, `SITE_INDEXABLE` |
| 3 | **Delivery area.** The postcode check only tests the format and whether it starts `LE`. Which postcodes do you actually deliver to, and are any `LE` areas excluded? | `src/enquiry.js` `parsePostcode`, wording in `src/main.js` |
| 4 | **How long enquiries are kept**, in the inbox and in Netlify, and who deletes them. | Privacy page |
| 5 | **Privacy contact**: the email address for privacy requests, and the exact legal name and registered address of the business. | Privacy page, footer |
| 6 | **Holiday closures** (bank holidays, Christmas). None are assumed. | `HOLIDAYS` in `src/data.js` |
| 7 | **Hero media.** The other firm's footage has been removed; the hero now has a plain branded background. Supply Watts-owned photos or film, with confirmation that Watts owns them, if you want imagery there. | `index.html` `.hero__stage` |
| 8 | **Prices.** None are shown. Say if you want "from" prices added. | Product pages |

## 2. Statements on the site that need your approval

**Accepted waste** (`src/data.js`, `yes` / `no` lists for each of the 11 waste types). Written from general industry practice, not from Watts' licence. Please check every list, in particular: fridges, tyres, paint, gas bottles and mattresses; whether soil can go in an inert skip; treated timber; and "small appliances" in general waste.

**Sizes offered per waste type** (`sizes` in `src/data.js`). Assumed: soil & muck 4 and 5 yard only; hardcore, inert and plasterboard up to 8 yard; garden up to 10 yard; wait & load 8, 10 and 16 yard; roll-on/roll-off for general, metal and mixed trade. The quote form and the server enforce exactly this list, so a wrong entry here blocks real enquiries.

**Skip dimensions and capacities** (`SIZES` in `src/data.js`). Yard sizes 4, 5, 8, 10, 16; cubic metres 3, 4, 6, 8, 12; bin-bag counts 35 to 160; lengths, widths and heights; roll-on/roll-off 20 to 30 m³ and 6.1 × 2.4 × 1.9 m. All are typical industry figures, not measurements of Watts' skips.

**Asbestos.** The site says Watts takes double-wrapped, bagged and cement asbestos in a "sealed, lockable container", "by arrangement", and that Watts is "Licensed to take asbestos by arrangement". This came from one third-party directory. Confirm the service exists, the wording, and the licence.

**Licence claims.** Footer: "Licensed waste carrier". Asbestos product page: "Licensed to take asbestos by arrangement". Please supply the carrier registration number if you want it shown.

**Delivery.** "We aim for next working day in LE postcodes, subject to availability" (product pages, FAQ) and "We deliver across Leicester and Leicestershire … usually the next working day" (waste-type pages). Council permits "arranged" and "added to the price".

**Scrap payments.** "Weighed and paid the same day", "same-day transfer", "No cash by law, so bring photo ID and your bank details", "computerised" weighbridge, the forklift driver "will talk you through it", collection of larger loads and vehicles, and "a skip of clean metal can pay for itself". Metals listed: copper, brass, aluminium, lead, stainless, cable, cast iron, steel, cars (ELV).

**Wait & load.** Described as a service Watts offers. Not confirmed anywhere.

**Opening hours.** Mon to Fri 07:30 to 16:30, Sat 07:30 to 11:30, Sun closed. From a directory listing roughly nine years old. Shown in the footer, the contact section and the "Today's hours" label. Left out of the structured data until confirmed.

**Contact details.** 0116 266 7497 and 0116 266 8684, Barkby Road, Leicester LE4 9LG, the Facebook link, the name "T. Watts Scrap Metal Merchants Ltd", and the strapline "Handling with care". The name, address and first number agree across several public listings.

**Other marketing lines.** "One family yard, one phone number"; badge "Most hired" on mixed trade; "Clean rubble gets the best rate"; "Sorted waste is cheaper to take".

## 3. Google review quotations

Eight quotations are shown on the homepage. They are now word-for-word extracts
from the review text supplied for this project, with "…" where a review is cut
short. Changes made in this round:

- Removed the five-star rating that was printed beside every name. The star
  ratings of these reviews are not known.
- Restored the reviewers' own wording where it had been tidied up.
- Removed one quotation (Andy Everett) that used only the favourable half of a
  mixed review, and replaced it with Nicholas Ball's.

Still needed from Watts: check each quotation against the live Google listing,
confirm the reviews are still published under those names, and decide whether
you are content to display reviewers' names. Reviews shown: David Parker,
Matthew Dunne, Maciej Benedyczak, Steve Phillips (cut before a complaint about
a pothole), Angela Joesbury, Ash Bash, Paul Carder, Nicholas Ball.

## 4. Direct submissions to Netlify Forms (review)

**How the queue can be reached.** Accepted enquiries reach the `skip-enquiry`
form in two ways:

1. Through the site: the drawer posts to `/api/enquiry`, the function validates
   it, then submits it to `skip-enquiry`. This is the only route the site uses.
2. Directly: Netlify Forms accepts a POST to the site with
   `form-name=skip-enquiry` from anyone, without going through the function.
   This is how Netlify Forms works and cannot be switched off while the form
   exists.

**Can an invalid waste/size combination get in?** Yes, by route 2. A direct
post skips every check the function makes: the catalogue combination, postcode
format, phone format, date range, origin check, minimum fill time and the
function's rate limit. It lands in the same submissions list and triggers the
same notification email. Netlify keeps only the field names declared in the
static form, but the values can be any text, so "Soil & muck" with
"16 yard", or free text, can appear.

**What still protects that route.**
- The honeypot: a direct post that fills `bot-field` is treated as spam by
  Netlify and does not notify.
- Netlify's own spam filter (Akismet) on form submissions.
- Netlify's plan limits on submissions per month.

**Practical effect.** Every enquiry is a request for a phone call, not a
booking or payment. A bad direct submission means at worst a wasted call or a
spam message in the inbox. It cannot book a skip, take money or change prices.
Most likely sources are spam bots, which the honeypot and spam filter mostly
catch; a person would have to deliberately bypass the site to send an
impossible combination.

**Options to close it (each needs a decision):**
- *Mark verified enquiries.* The function adds a field such as `checked-by-site`
  containing a secret value stored as a Netlify environment variable. Direct
  posts cannot know the value, so staff can tell them apart in the inbox. Needs
  one environment variable set in Netlify. Does not stop the email being sent.
- *Stop using Netlify Forms as the store.* The function sends the email itself
  through an email provider, or stores enquiries in Netlify Blobs and notifies,
  and the static form is removed so there is no direct route. Needs a choice of
  provider, an API key, and a rewrite of the privacy page's "who receives it".
- *Accept the current position* until launch, given the low practical risk.
