import { PlaywrightCrawler } from 'crawlee';
import { saveListing } from '../shared/schema.js';

const crawler = new PlaywrightCrawler({
    async requestHandler({ page, enqueueLinks, request }) {
        if (request.label === 'DETAIL') {
            const title = await page.textContent('h1');
            const price = await page.textContent('.price-class'); // Simplified selector
            // ... extract logic ...
            await saveListing({ title, price, url: request.url });
        } else {
            await enqueueLinks({ selector: 'a.listing-link', label: 'DETAIL' });
        }
    },
});

await crawler.run(['https://house.jumia.co.ke/']);
