"""Browser e2e against the real local Nest API with external services replaced."""
import os
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'output' / 'python-deps'))
from playwright.sync_api import sync_playwright, expect

URL = os.environ.get('E2E_URL', 'http://127.0.0.1:3301')


class BrowserE2E(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(channel='msedge', headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def setUp(self):
        self.context = self.browser.new_context(viewport={'width': 1280, 'height': 900})
        # External cover images are irrelevant to behavior and may be unreachable offline.
        self.context.route('https://**/*', lambda route: route.abort())
        self.page = self.context.new_page()
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.page.goto(URL)
        self.page.wait_for_load_state('networkidle')
        expect(self.page.get_by_role('heading', name='PC Test Game')).to_be_visible()

    def tearDown(self):
        self.assertEqual(self.errors, [])
        self.context.close()

    def ps5(self):
        self.page.get_by_role('button', name='PS5', exact=True).click()
        expect(self.page.get_by_role('heading', name='Ghost of Tsushima VERSÃO DO DIRETOR')).to_be_visible()

    def test_switching_platform_and_subscription_price(self):
        self.ps5()
        expect(self.page.locator('.now')).to_contain_text('146,95')
        self.page.get_by_role('button', name='Filtros e lojas').click()
        self.page.get_by_role('checkbox', name='Incluir descontos do PS Plus').check()
        expect(self.page.locator('.now')).to_contain_text('99,90')
        expect(self.page.locator('.subscription')).to_have_text('PS Plus')
        self.page.get_by_role('button', name='Fechar', exact=True).click()
        self.page.reload()
        expect(self.page.locator('.now')).to_contain_text('99,90')

    def test_hidden_games_and_filters_are_isolated(self):
        self.page.get_by_role('button', name='Não me interessa').click()
        expect(self.page.get_by_role('heading', name='PC Test Game')).not_to_be_visible()
        self.ps5()
        expect(self.page.get_by_role('button', name='Ocultos (0)')).to_be_visible()
        self.page.get_by_role('button', name='PC', exact=True).click()
        expect(self.page.get_by_role('heading', name='PC Test Game')).not_to_be_visible()
        expect(self.page.get_by_role('button', name='Ocultos (1)')).to_be_visible()

    def test_search_empty_state_and_clear(self):
        self.ps5()
        self.page.get_by_role('searchbox', name='Buscar jogo').fill('jogo inexistente')
        expect(self.page.get_by_role('heading', name='Nenhum jogo encontrado')).to_be_visible()
        self.page.get_by_role('button', name='Limpar busca').click()
        expect(self.page.locator('app-deal-card')).to_have_count(1)

    def test_mobile_layout_and_rating_tooltip(self):
        self.page.set_viewport_size({'width': 375, 'height': 812})
        self.ps5()
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'), 375)
        expect(self.page.locator('.steam')).to_contain_text('97%')
        self.page.locator('.steam').focus()
        expect(self.page.get_by_role('tooltip')).to_contain_text('4 ou 5 estrelas')
        self.page.screenshot(path=str(ROOT / 'output' / 'ps5-mobile.png'), full_page=True)

    def test_loading_and_error_do_not_show_pc_cards_under_ps5(self):
        self.page.route('**/api/deals?*platform=ps5*', lambda route: route.abort())
        self.page.get_by_role('button', name='PS5', exact=True).click()
        expect(self.page.get_by_role('heading', name='A API não respondeu')).to_be_visible()
        expect(self.page.get_by_role('heading', name='PC Test Game')).not_to_be_visible()


if __name__ == '__main__':
    unittest.main(verbosity=2)
