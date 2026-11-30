from normalize import normalize, chapter_intro


def test_cuv_quotes_and_ideographic_space():
    assert normalize('zh', '「　神爱世人，') == '神爱世人，'


def test_no_digits_left():
    for lang in ['en', 'es', 'fr', 'zh', 'vi']:
        out = normalize(lang, 'He was 120 years and 7 days')
        assert not any(c.isdigit() for c in out), (lang, out)


def test_english_numbers():
    assert normalize('en', '25 years') == 'twenty-five years'
    assert normalize('en', '144000') == 'one hundred and forty-four thousand'


def test_chinese_numbers():
    assert normalize('zh', '第3章') == '第三章'
    assert normalize('zh', '第16节') == '第十六节'


def test_intro_matches_app_reference():
    assert chapter_intro('en', 'John', 3) == 'John, chapter three.'
    assert chapter_intro('zh', '约翰福音', 3) == '约翰福音，第三章。'
    assert chapter_intro('vi', 'Giăng', 3) == 'Sách Giăng, đoạn ba.'


def test_whitespace_collapsed():
    assert normalize('fr', '  Car   Dieu ¶ a ') == 'Car Dieu a'
