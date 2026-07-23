/**
 * Nyumba Find — Property24 Kenya Scraper
 * https://www.property24.co.ke/
 *
 * Scrapes listing cards from search results pages and the
 * detail page for each listing (price, beds, baths, contact, etc.)
 */

const { Actor } = require('apify');
const { PlaywrightCrawler, Dataset } = require('crawlee');
const { normalize } = require('../shared/schema');

const SOURCE = 'property24.co.ke';

await Actor.main(async () => {
  const input = await Actor.getInput();
  const {
    startUrls = [
      { url: 'https://www.property24.co.ke/property-for-rent' },
      { url: 'https://www.property24.co.ke/property-for-sale' }
    ],
    maxItems = 100,
    proxyType = 'SHADER'
  } = input;

  const proxyConfig = proxyType === 'NONE'
    ? undefined
    : { useApifyProxy: true, apifyProxyGroups: proxyType === 'RESIDENTIAL' ? ['RESIDENTIAL'] : ['SHADER'] };

  const stats = { found: 0, scraped: 0, failed: 0 };

  const crawler = new PlaywrightCrawler({
    proxyConfiguration: proxyConfig,
    maxRequestsPerMinute: 30,
    requestHandlerTimeoutSecs: 60,
    headless: true,

    async requestHandler({ request, page, log, enqueueLinks }) {
      log.info(`Processing: ${request.url}`);

      // ---- LISTING PAGE ----
      if (/\/(property-for-rent|property-for-sale|property-to-rent|apartments-for-rent|houses-for-rent|property-for-sale\/.*)$/i.test(request.url) && !request.url.match(/\/listing\//i)) {
        // Extract listing card data + links
        const cards = await page.$$eval('.p24_listing, .p24_regularTile, .js_listingTile, [class*="listingTile"]', (els) =>
          els.map((el) => {
            const linkEl = el.querySelector('a[href*="/listings/"]');
            const link = linkEl ? linkEl.href : null;
            const title = el.querySelector('.p24_title, .p24_description, h3, h2')?.textContent?.trim() || '';
            const price = el.querySelector('.p24_price, [class*="price"]')?.textContent?.trim() || '';
            const location = el.querySelector('.p24_location, [class*="location"]')?.textContent?.trim() || '';
            const img = el.querySelector('img')?.src || '';
            return { link, title, price, location, photo: img };
          })
        );

        // Also try the new layout
        const cardsAlt = await page.$$eval('[data-listing-id], article a[href*="/listings/"]', (els) =>
          els.map((el) => {
            const a = el.tagName === 'A' ? el : el.querySelector('a[href*="/listings/"]');
            const link = a ? a.href : null;
            const title = el.querySelector('h2, h3, h4, [class*="title"]')?.textContent?.trim() || '';
            const price = el.querySelector('[class*="price"]')?.textContent?.trim() || '';
            const location = el.querySelector('[class*="location"], [class*="address"]')?.textContent?.trim() || '';
            const img = el.querySelector('img')?.src || '';
            return { link, title, price, location, photo: img };
          })
        );

        const all = [...cards, ...cardsAlt].filter((c) => c.link);
        stats.found += all.length;
        log.info(`Found ${all.length} cards on ${request.url}`);

        // Enqueue detail pages
        for (const c of all.slice(0, maxItems - stats.scraped)) {
          await crawler.addRequests([{ url: c.link, userData: { card: c } }]);
        }

        // Enqueue next page
        await enqueueLinks({
          selector: 'a[href*="?Page="], a.pagination_next, a[rel="next"]',
          globs: ['**/property-for-rent**', '**/property-for-sale**']
        });
        return;
      }

      // ---- DETAIL PAGE ----
      if (request.userData?.card) {
        try {
          await page.waitForSelector('h1, .p24_listingDetails', { timeout: 10000 }).catch(() => {});

          const details = await page.evaluate(() => {
            const text = (sel) => document.querySelector(sel)?.textContent?.trim() || '';
            const allText = document.body.innerText;
            const phone = (allText.match(/(?:\+254|0)\s*7\d{2}[\s-]?\d{3}[\s-]?\d{3}/) || [''])[0];
            return {
              title: text('h1') || text('.p24_listingTitle'),
              price: text('.p24_price, [class*="price"]'),
              location: text('.p24_listingAddress, [class*="address"]') || text('[class*="location"]'),
              bedrooms: text('[class*="Bedroom"] [class*="value"], [class*="beds"]'),
              bathrooms: text('[class*="Bathroom"] [class*="value"], [class*="baths"]'),
              propertyType: text('[class*="propertyType"], [class*="Type"] [class*="value"]'),
              amenities: [...document.querySelectorAll('[class*="feature"], [class*="amenity"]')]
                .map((e) => e.textContent?.trim()).filter(Boolean).slice(0, 10),
              description: text('[class*="description"]'),
              contact: phone
            };
          });

          const card = request.userData.card;
          const merged = {
            ...card,
            ...details,
            url: request.url,
            link: request.url,
            // Normalize title
            title: details.title || card.title
          };

          const listing = normalize(merged, SOURCE);
          await Dataset.pushData(listing);
          stats.scraped++;
          log.info(`✓ Scraped: ${listing.title} — KSh ${listing.price}`);
        } catch (err) {
          stats.failed++;
          log.error(`Failed on ${request.url}: ${err.message}`);
        }
      }
    },

    failedRequestHandler({ request, log }, error) {
      stats.failed++;
      log.error(`Request failed: ${request.url} — ${error.message}`);
    }
  });

  await crawler.run(startUrls);
  await Actor.setStatusMessage(`Done — scraped ${stats.scraped}/${stats.found} (${stats.failed} failed)`);
  console.log(JSON.stringify({ ok: true, ...stats }));
});
