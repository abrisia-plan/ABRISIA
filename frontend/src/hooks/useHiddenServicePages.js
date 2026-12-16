import useHiddenPages from './useHiddenPages';

/**
 * Pages de services (data/servicePages.json) masquées dans l'admin.
 * Une seule source pour tout le site : la liste des pages masquées (useHiddenPages),
 * qui contient déjà les pages de services masquées. Retourne les « slugs » (sans le /).
 */
const useHiddenServicePages = () => {
  const pages = useHiddenPages();
  return { hidden: pages.map((p) => p.replace(/^\//, '')), ready: true };
};

export default useHiddenServicePages;
