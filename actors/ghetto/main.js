import { PlaywrightCrawler } from 'crawlee';
import { saveListing } from '../shared/schema.js';

const crawler = new PlaywrightCrawler({
    async requestHandler({ page, enqueueLinks, request }) {
        if (request.label === 'DETAIL') {
            const title = await page.textContent('.listing-title');
            const price = await page.textContent('.price');
            // Extract details from ghetto.co.ke structure...
            await saveListing({ title, price, url: request.url, source: 'ghetto.co.ke' });
        } else {
            await enqueueLinks({ selector: 'a.property-link', label: 'DETAIL' });
        }
    },
});

await crawler.run(['https://ghetto.co.ke/']);
