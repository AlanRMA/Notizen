/**
 * Corre antes do store/UI: limpa dados de teste e prepara onboarding.
 * Deve ser o primeiro import de main.tsx.
 */
import { runFirstRunMigration } from './i18n/onboarding';

runFirstRunMigration();
