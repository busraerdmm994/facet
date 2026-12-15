"""Facet yüz gruplama motoru.

Aşamalar sırasıyla: ön işleme -> yüz tespiti -> hizalama -> kalite filtresi
-> öznitelik çıkarımı -> boyut indirgeme -> kümeleme. Her aşama ayrı bir
modüldedir ve arayüzdeki ayarlarla (config.PipelineSettings) seçilir.
"""

__version__ = "0.1.0"
