/**
 * Nyumba Find — BuyRent Kenya Scraper
 * https://www.buyrentkenya.com/
 */

const { Actor } = require('apify');
const { PlaywrightCrawler, Dataset } = require('crawlee');
const { normalize } = require('../shared/schema');

const SOURCE = 'buyrentkenya.com';

await Actor.main(async () => {
  const input = await Actor.getInput();
  const {
    startUrls = [
      { url: 'https://www.buyrentkenya.com/houses-for-rent' },
      { url: 'https://www.buyrentkenya.com/apartments-for-rent' },
      { url: 'https://www.buyrentkenya.com/houses-for-sale' }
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
    maxRequestsPerMinute: 25,
    requestHandlerTimeoutSecs: 60,
    headless: true,

    async requestHandler({ request, page, log, enqueueLinks }) {
      log.info(`Processing: ${request.url}`);

      const isDetail = /\/listings\/\d+/i.test(request.url);

      // ---- LISTING PAGE ----
      if (!isDetail) {
        const cards = await page.$$eval('.listing-card, .item, [class*="listing"]', (els) =>
          els.map((el) => {
            const a = el.querySelector('a[href*="/listings/"]');
            const link = a ? a.href : null;
            const title = el.querySelector('h2, h3, .title, [class*="title"]')?.textContent?.trim() || '';
            const price = el.querySelector('.price, [class*="price"], .amount')?.textContent?.trim() || '';
            const location = el.querySelector('.location, [class*="location"], .address')?.textContent?.trim() || '';
            const img = el.querySelector('img')?.src || el.querySelector('img')?.getAttribute('data-src') || '';
            return { link, title, price, location, photo: img };
          })
        );

        const valid = cards.filter((c) => c.link);
        stats.found += valid.length;
        log.info(`Found ${valid.length} cards`);

        for (const c of valid.slice(0, maxItems - stats.scraped)) {
          await crawler.addRequests([{ url: c.link, userData: { card: c } }]);
        }

        await enqueueLinks({
          selector: 'a.next, a[rel="next"], .pagination a',
          globs: ['**/houses-for-rent**', '**/apartments-for-rent**', '**/houses-for-sale**']
        });
        return;
      }

      // ---- DETAIL PAGE ----
      try {
        await page.waitForSelector('h1, .listing-title, [class*="detail"]', { timeout: 10000 }).catch(() => {});

        const details = await page.evaluate(() => {
          const text = (sel) => document.querySelector(sel)?.textContent?.trim() || '';
          const allText = document.body.innerText;
          const phone = (allText.match(/(?:\+254|0)\s*7\d{2}[\s-]?\d{3}[\s-]?\d{3}/) || [''])[0];
          // BuyRentKenya typically shows beds/baths as icons
          const bedBath = allText.match(/(\d+)\s*Bed/i);
          const bathMatch = allText.match(/(\d+)\s*Bath/i);
          return {
            title: text('h1') || text('.listing-title'),
            price: text('.price, [class*="price"], h2.price'),
            location: text('.location, [class*="location"], .address'),
            bedrooms: bedBath ? bedBath[1] : '',
            bathrooms: bathMatch ? bathMatch[1] : '',
            propertyType: text('.property-type, [class*="propertyType"]'),
            amenities: [...document.querySelectorAll('.features li, .amenities li, [class*="feature"] li')]
              .map((e) => e.textContent?.trim()).filter(Boolean).slice(0, 10),
            description: text('.description, [class*="description"]'),
            contact: phone
          };
        });

        const card = request.userData?.card || {};
        const merged = { ...card, ...details, url: request.url, link: request.url };
        merged.title = details.title || card.title;

        const listing = normalize(merged, SOURCE);
        await Dataset.pushData(listing);
        stats.scraped++;
        log.info(`✓ ${listing.title} — KSh ${listing.price}`);
      } catch (err) {
        stats.failed++;
        log.error(`Failed ${request.url}: ${err.message}`);
      }
    },

    failedRequestHandler({ request, log }, error) {
      stats.failed++;
      log.error(`Failed: ${request.url} — ${error.message}`);
    }
  });

  await crawler.run(startUrls);
  await Actor.setStatusMessage(`Done — scraped ${stats.scraped}/${stats.found} (${stats.failed} failed)`);
  console.log(JSON.stringify({ ok: true, ...stats }));
});
