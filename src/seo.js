export const siteUrl = 'https://fitzjohn.dev';

export const pages = [
    {
        path: '/',
        name: 'Home',
        title: 'William Fitzjohn | Software Developer & Cloud Engineer',
        description: 'William Fitzjohn builds tools, data apps, and digital experiences. Explore his software projects, privacy-focused browser tools, and cloud engineering background.',
        type: 'WebPage'
    },
    {
        path: '/projects/',
        name: 'Projects',
        title: 'Projects | William Fitzjohn',
        description: 'Explore William Fitzjohn\'s software projects, including browser tools, Contour drainage maps, RFP Gator, Fitzjohn Weddings, TwitchAlert, and web applications.',
        type: 'CollectionPage'
    },
    {
        path: '/tools/',
        name: 'Tools',
        title: 'Private Browser Tools | William Fitzjohn',
        description: 'Free, private browser tools for Wi-Fi and WireGuard QR codes, JWT decoding, JSON/YAML formatting and diffing, random strings, SHA-256 hashes, and waveforms.',
        type: 'CollectionPage'
    },
    {
        path: '/about/',
        name: 'About',
        title: 'About William Fitzjohn | Software Developer & Cloud Engineer',
        description: 'Meet William Fitzjohn, a software developer and cloud engineer. Learn about his projects, career, computing education, and certifications.',
        type: 'AboutPage'
    }
];

export function getSeo(pathname) {
    const path = pathname === '/home' || pathname === '/home/'
        ? '/'
        : `${pathname.replace(/\/+$/, '')}/`;
    const page = pages.find((entry) => entry.path === path);
    const title = page ? page.title : 'Page Not Found | William Fitzjohn';
    const description = page ? page.description : 'This page could not be found. Explore William Fitzjohn\'s home, projects, tools, and about pages.';
    const url = `${siteUrl}${path}`;
    const image = `${siteUrl}/imgs/BigFitzjohnLogo.png`;
    const schema = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'WebSite',
                '@id': `${siteUrl}/#website`,
                url: `${siteUrl}/`,
                name: 'William Fitzjohn',
                alternateName: 'fitzjohn.dev'
            },
            {
                '@type': 'Person',
                '@id': `${siteUrl}/#person`,
                name: 'William Fitzjohn',
                url: `${siteUrl}/`,
                image: `${siteUrl}/imgs/Me.JPG`,
                sameAs: [
                    'https://github.com/WilliamFitzjohn',
                    'https://www.linkedin.com/in/WilliamFitzjohn'
                ]
            },
            {
                '@type': page ? page.type : 'WebPage',
                '@id': `${url}#webpage`,
                url,
                name: title,
                description,
                isPartOf: { '@id': `${siteUrl}/#website` },
                about: { '@id': `${siteUrl}/#person` },
                ...(page && path !== '/' ? { breadcrumb: { '@id': `${url}#breadcrumb` } } : {})
            },
            ...(page && path !== '/' ? [{
                '@type': 'BreadcrumbList',
                '@id': `${url}#breadcrumb`,
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/` },
                    { '@type': 'ListItem', position: 2, name: page.name, item: url }
                ]
            }] : [])
        ]
    };
    return {
        title,
        url,
        schema,
        meta: {
            description,
            robots: page ? 'index, follow' : 'noindex, follow',
            'og:title': title,
            'og:description': description,
            'og:type': 'website',
            'og:url': url,
            'og:site_name': 'William Fitzjohn',
            'og:image': image,
            'og:image:width': '768',
            'og:image:height': '768',
            'og:image:alt': 'Fitzjohn logo',
            'twitter:card': 'summary_large_image',
            'twitter:title': title,
            'twitter:description': description,
            'twitter:image': image,
            'twitter:image:alt': 'Fitzjohn logo'
        }
    };
}
