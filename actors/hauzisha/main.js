import { PlaywrightCrawler } from 'crawlee';
import { saveListing } from '../shared/schema.js';

const crawler = new PlaywrightCrawler({
    async requestHandler({ page, enqueueLinks, request }) {
        if (request.label === 'DETAIL') {
            const title = await page.textContent('h1.title');
            const price = await page.textContent('.price-display');
            // Extract details from hauzisha.co.ke structure...
            await saveListing({ title, price, url: request.url, source: 'hauzisha.co.ke' });
        } else {
            await enqueueLinks({ selector: 'a.item-link', label: 'DETAIL' });
        }
    },
});

await crawler.run(['https://hauzisha.co.ke/']);
