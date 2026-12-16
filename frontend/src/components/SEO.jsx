import React from 'react';
import { Helmet } from 'react-helmet-async';
import useHiddenPages from '../hooks/useHiddenPages';

const SITE_URL = 'https://www.abrisia-plan.ca';
const SITE_NAME = 'Abrisia Plan';

const SEO = ({ 
  title, 
  description, 
  path = '/', 
  type = 'website',
  image,
  noindex = false 
}) => {
  const fullTitle = title 
    ? `${title} | ${SITE_NAME}` 
    : `Plans pour permis de construction au Québec | ${SITE_NAME}`;
  const fullUrl = `${SITE_URL}${path}`;
  // Page cachée dans l'admin (Menu du site) : Google ne doit pas l'afficher
  const pagesCachees = useHiddenPages();
  const cachee = noindex || pagesCachees.includes(path);
  const defaultDescription = "Plans pour permis de construction : maison, chalet, mini-maison, plex et garage. Partout au Québec et au Canada, en français, 100 % en ligne. Plans dès 800 $.";
  const desc = description || defaultDescription;

  return (
    <Helmet>
      <title>{fullTitle}</title>
      <meta name="description" content={desc} />
      <link rel="canonical" href={fullUrl} />
      {cachee && <meta name="robots" content="noindex, follow" />}
      
      {/* Open Graph */}
      <meta property="og:type" content={type} />
      <meta property="og:url" content={fullUrl} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={desc} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:locale" content="fr_CA" />
      {image && <meta property="og:image" content={image} />}
      
      {/* Twitter */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={desc} />
      {image && <meta name="twitter:image" content={image} />}
    </Helmet>
  );
};

export default SEO;
