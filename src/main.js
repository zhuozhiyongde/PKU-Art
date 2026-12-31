import initializeCourseVideoSeek from './courseVideoSeek.js';
import applyStylesForCurrentPage from './style.js';
import { initializeThemeManager, initializeThemeToggleButton } from './theme.js';
import {
    initializeLogoNavigation,
    ensureSidebarVisible,
    overrideSiteIcons,
    removeCourseSerialNumbers,
    initializeDirectDownload,
    redirectGlobalMoreLink,
    enableDirectOpenLinks,
    manageElectiveCourseQueryForm,
    insertHTMLForDebug,
    initializeBatchDownload,
    refactorIaaaPage,
    refactorElectiveFaqPage,
    refactorElectivePlanPage,
    refactorElectiveWorkPage,
    refactorElectiveCourseQueryPage,
    refactorElectiveSupplementPage,
} from './utils.js';

applyStylesForCurrentPage();
initializeThemeManager();
initializeThemeToggleButton();
initializeLogoNavigation();
ensureSidebarVisible();
overrideSiteIcons();
removeCourseSerialNumbers();
initializeDirectDownload();
initializeCourseVideoSeek();
redirectGlobalMoreLink();
enableDirectOpenLinks();
manageElectiveCourseQueryForm();
initializeBatchDownload();
refactorIaaaPage();
refactorElectiveFaqPage();
refactorElectivePlanPage();
refactorElectiveWorkPage();
refactorElectiveCourseQueryPage();
refactorElectiveSupplementPage();
// insertHTMLForDebug();
