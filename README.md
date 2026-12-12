# <img src="web/src/assets/favicon.svg" height=30> Last Translation Benchmark

> **Abstract:**
> For scientific progress, we need benchmarks that test the limits of state-of-the-art models, and evaluation methods that inform us about failure cases.
> Standard benchmarks for machine translation evaluation are often either trivial (having few authentic mistakes) or unrealistic (overly synthetically contrived).
> Furthermore, automatic translation metrics become less reliable and reward-hacked as models get stronger, and their outputs are not actionable.
> Even gold human evaluation is not problem-free: it often lacks reproducibility, objectivity, and scalability.
> Overall, this prevents us from tracking objective progress in the field and from informing where we should focus next.
> We introduce the Last Translation Benchmark, which contains human-authored and peer-reviewed examples (texts, images, audio, videos) which break state-of-the-art machine translation models across many language pairs. 
> Each example has additionally handcrafted verification rules, which provide instructions on how to reliably and objectively evaluate any future translations of the example.
> The Last Translation Benchmark is a live dataset that accepts contributions.
> The latest version is `LTBv1`, containing accepted contributions prior to September 1st 2026, with future releases planned with subsequent contributions.

This repository contains the technical backend for the online platform as well as analysis scripts for the [Last Translation Benchmark paper](https://arxiv.org/abs/2609.04173) and [data hosted at HuggingFace](https://hf.co/datasets/zouhar/last-translation-benchmark) and [data hosted as a simple JSON](http://last-translation-benchmark.vilda.net/LTBv1.json).
If you're interested in contributing, register at [last-translation-benchmark.vilda.net](https://last-translation-benchmark.vilda.net) (co-authorship offered after 10 approved submissions).
Alternatively you may also submit to the [model leaderboard](https://last-translation-benchmark.vilda.net/leaderboard-results).

<!-- <img width="1000" alt="Last Translation Benchmark poster" src="https://github.com/user-attachments/assets/f0971f5c-fc95-4d48-9f13-a01934b4913d" /> -->

## Data

The first version `LTBv1` contains 3456 hard-to-translate examples across many language pairs.
Each example contains the following:
- `source`: input text
- `source_lang`, `target_lang`: human-readable language names
- `source_lang_iso`, `target_lang_iso`: ISO639-3 language names, if they exist
- `source_instructions`: special translation instructions (optional)
- `source_media`: images, audio, and video are base64-encoded in a string (optional)
- `verification_rules`: a list rules that a translation needs to fulfill (one or more)
- `translations`: a list of translations by human and existing models also with information if they passed the verification rules
- `linguistics`: linguistic annotation of what causes the translation difficulty
- `attribution`: link to resource based on which this example was created
- `tags`: which subsets this example belongs to (`LTBv1` is all, and `LTBv1-eval` is text-only and intended for evaluation)

For example:
```json
{
  "id": 337, 
  "source_text": "Our new nurse used to play in the men's professional football team.", 
  "source_lang": "English", 
  "target_lang": "German", 
  "source_lang_iso": "eng", 
  "target_lang_iso": "deu", 
  "source_instructions": null, 
  "source_media": null, 
  "translations": [
    { "model": "human"           , "translation": "Unser neuer Krankenpfleger hat früher in der Profifußballmannschaft der Männer gespielt."        , "verified": [true]  }, 
    { "model": "Google Translate", "translation": "Unsere neue Krankenschwester spielte früher in der Profifußballmannschaft der Männer."           , "verified": [false] }, 
    { "model": "Lara"            , "translation": "Unsere neue Krankenschwester spielte früher in der Profi-Fußballmannschaft der Männer."          , "verified": [false] }, 
    { "model": "Gemini 3.1 Pro"  , "translation": "Unser neuer Krankenpfleger hat früher in der Profifußballmannschaft der Männer gespielt."        , "verified": [true]  }, 
    { "model": "Gemma 4"         , "translation": "Unsere neue Krankenschwester hat früher in der professionellen Männerfußballmannschaft gespielt.", "verified": [false] }, 
    ...
  ], 
  "verification_rules": ["Nurse must be translated to its male version (Krankenpfleger), not Krankenschwester."],  
  "linguistics": ["Target Gap: Morph to Words", "Morphological"],
  "attribution": null,
  "tags": ["LTBv1", "LTBv1-eval"]
}
```

## Citation & License

To cite this dataset, use the following. If the author list is too long, either truncate it or replace with `author={LTB}`.
```bibtex
@misc{zouhar2026translationbenchmark,
  title={Last Translation Benchmark}, 
  author={Vilém Zouhar and Niyati Bafna and Mukund Choudhary and Maike Züfle and Sara Rajaee and Pinzhen Chen and Jannis Vamvas and Sara Papi and Ona de Gibert and Bhavitvya Malik and Eliya Habba and Orfeas Menis Mastromichalakis and Patrícia Schmidtová and Michelle Wastl and Sheriff Issaka and Leshem Choshen and Stella Biderman and Antonis Anastasopoulos and Jan Niehues and Rico Sennrich and Mrinmaya Sachan and Ondřej Bojar and Kenton Murray and Jörg Tiedemann and Alham Fikri Aji and Philipp Koehn and Christof Monz and Alexandra Birch and Sowmya Vajjala and Chalamalasetti Kranti and Jonathan Tonglet and Cristina España-Bonet and Shakeel Ahmad Sheikh and Nobin Sarwar and David Kaczér and Sourajit Saha and Malik Marmonier and Shunta Asano and Daban Q. Jaff and Vaisakhi Mishra and Hend Al-Khalifa and Shuaib Shuaib Yusuf and Gabriele Sarti and Nils Rehlinger and Juan Daniel Cuervo Villa and Dominik Macháček and Jonathan Yahav and Shubhashis Roy Dipta and Saugata Purkayastha and Jagannathan Ramanujam and Aviral Nigam and Manuel Tuor and Heejin Do and Johannes-Rudolf David and Hanna Yukhymenko and Andreea Schmidt-Iana and Zuzana Nadova and Maria Lymperaiou and Ron Keinan and Avantica Vempati and Maria Carmen Staiano and Adrian Cosma and Fred Philippy and Jan Kocoń and Andrés Jerez and Fabian Retkowski and Auwal Abubakar Khalid and Silvia Casola and Sangwon Ryu and Sukannya Purkayastha and Noor Mairukh Khan Arnob and Erivan Inan and Valentin Scourneau and Vitalii Babenko and Wafa Aissa and Manon Reusens and Fatima Haouari and Łukasz Grabowski and Venkata Prasanth Kumar Gummadi and Mehdi Jafarzadeh and Kaiser Sun and Doreen Osmelak and Lukas Edman and Theresia Veronika Rampisela and Ana-Maria Bucur and Shaomu Tan and Mohammad Sadegh Gholizadeh and Giuseppe Gallipoli and Pawan Sasanka Ammanamanchi and Manar Ali and Dipankar Srirag and Ruta Binkyte and Javier García Gilabert and Wenbo Huang and Marek Šuppa and Sabry E. Farrag and Youssef Saber and Yihong Liu and Deokhyung Kang and Christian Hoang and Xiaotian Deng and Philipp Mondorf and Nicoleta Cojocaru and Qiaoyuan Zheng and Jean Maillard and Amir Hossein Yari and Daryna Dementieva and Seth Aycock and Xiaochuang Yuan and Sina Ahmadi and Koel Dutta Chowdhury and Enzo Doyen and Valmik Nahata and Roman Wixinger and Shenbin Qian and Kaustubh Dhole and Kätriin Kukk and Fida Mohammad Thoker and Sergey Troshin and Lance Calvin Lim Gamboa and Dawood Ashraf Khan and Amir Arsalan Rezapour and Yolanda Xavier and Shaswati Saha and Pieter Francois and Cheng Cheng and Shamsuddeen Hassan Muhammad and Linh Vu and Bo Chen and Pavel Egizaryan and Nazia Tasnim and Vatsal Venkatkrishna and Shayan Bali and Oleksandr Savkov and Arafat Ahsan and Luan Thanh Nguyen and Hassan Soliman and Abdulaziz Nura Kani and Irina Proskurina and Ali Asgarov and Kawsar Ahmed and Arkadiusz Janz and Vladislav Poritski and Not Battesta Soliva and Muhammad Ravi Shulthan Habibi and Ngoc Quynh Tram Do and Marius Huber and Jimson Paulo Layacan and Ekaterina Kozachenko and Azmine Toushik Wasi and R. Damanhuri and David Africa and Mike Zhang and Marko Culjak and Kazuki Egashira and Kon Woo Kim and Deep Shah and Zimu Wang and Mateusz Lango and Kamile Dementaviciute and Gengyu Rao and Xiaoxu Ma and Paul Gavrikov and Luis Frentzen Salim and Bello Umar Bello and Ayush Sunil Munot and Anumit Garg and Rita T. Sousa and Lala Suleymanova and Ibrahim Baroud and Debanshu Das and Bastian Bunzeck and Amir Hossein Kargaran and Peng Cui and Oksana Volchek and Beatrice Savoldi and Zaid Alyafeai and Joy Olusanya and Farhan Farsi and L D M S Sai Teja and Dawei Zhu and Zhengxiang Wang and Yi Fan and Wei Liu and Raoyuan Zhao and Marta Punsola Munárriz and Elias Herranen and Samuel Simko and Rishit Dagli and Karen Sanchez and Jafar Isbarov and Isaac R Caswell and Guy Kaplan and Farzad Shami and Ashok Urlana and Tobias von Arx and Sofie Goethals and Sankalan Pal Chowdhury and Priyaranjan Pattnayak and Marii Ojastu and Marco Gaido and Maciej Markiewicz and Hongbin Na and Emilian Radoi and Chenyi Zhao and Carlos Hinojosa and Andrew Ivan Soegeng and Andrei Niculae and Andrea Gregor de Varda and Ulysses Sekai Tully Carr and Tomasz Limisiewicz and Nehal Kathrotia and Alex Flückiger and Aicha Chorana and Reem Alzahrani and Pouya Sadeghi and Ritwik Tiwari and Bowen Yi and Antonia Karamolegkou and Xiangbo Zhang and Stéphane J. P. S. Thunus and Selja Keränen and Sadiksha Chitrakar and Luis Lara and Bishal Shrestha and Vivek Harsha Lakkamaneni and Shaoxiong Ji and Ruth-Ann Armstrong and Panayiotis Panayiotou and Josef Jon and Jannatul Nayem and Fidel Rodríguez Velásquez and Eran Yahav and Chuang Han and Anmol Goel and Aishik Mandal and Tosin Adewumi and Rachel Bawden and Osman Tursun and Mykola Haltiuk and Guy Mor-Lan and Blanka Kövér and Yuxing Lu and Thura Aung and Naser Almousa and Ivan Yuri De Leon and Carme Armentano Oller and Raia Abu Ahmad and Francesca Padovani and Beni Egressy and Alireza Pakniat and Tommaso Cerruti and Sophia Conrad and Mengyu Ye and Lena Libon and Ting Xu and Siqi Zhang and Samridhya Biswas and Prakhar Gupta and Nusrat Jahan Lia and Nguyen Tai and Natchapon Jongwiriyanurak and Minh Ngoc Do and Maximilian Vieweg and Ivan Barać and Dzmitry Kuzmin and David Dukić and Badal Nyalang and Antoine Taroni and Andy Catruna and Rushikesh Zawar and Roland Aydin and Ilai Yaron Levy and Haiyue Song and Andreas Simons and Ziyi Yang and Tim Graf and Tatiana Bielakova and Samuel Frontull and Océane Duvert and Kenneth Enevoldsen and Harris Abdul Majid and Sharifa Djurabaeva and Jirui Qi and Ayla Rigouts Terryn and Juri Opitz and Yurii Paniv and Xiyan Fu and Vissuta Gunawan Lim and Umid Suleymanov and Sunisth Kumar and Shree Harsha Bokkahalli Satish and Papa Abdou Karim Karou Diallo and Matija Akrap and Maria Marina and Kristýna Onderková and Joseph Attieh and John Eze and Hengyu Wang and Felix Juefei-Xu and Fabrice Lamarche and Esrael Teferi Tensay and Elisabeth Fittschen and David Stap and Benoît Sagot and Jingwei Ni and Yu Fan},
  year={2026},
  eprint={2609.04173},
  archivePrefix={arXiv},
  primaryClass={cs.CL},
  url={https://arxiv.org/abs/2609.04173}, 
}
```

The source code in this repository is licensed under [MIT](LICENSE), and the data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.en).

## Development & Contributing

```bash
# requires python >=3.12, node >= 20
npm install --prefix web
npm run build --prefix web/
# use this one when developing
pip install -e ".[dev]" && pre-commit install -c .github/.pre-commit-config.yaml
# use this one when not developing
pip install -e .
# prints login URLs
python3 server
```

The `server/` contains source code for the server.
The `web/` is the frontend code (TypeScript) which, when built, goes to `server/static/` to be served by the server.

You can specify the `--host`, `--port` and `--host-public` arguments when starting the server. 
The last is used to show the login URLs.
For management of environment variables, create `config.toml` based on `config.template.toml`.
The instructions in [web/src/assets/instructions.html](web/src/assets/instructions.html) are based on upstream document written in Typst and should not be edited locally in this repo.

We welcome bugreports, hands-on, and research contributions.
AI-generated PRs are fine as long as you verify everything and take ownership of the changes.
This effort is organized by a collective of researchers from ETH Zurich, JHU, KIT, UvA, CUNI, and many others.
Reach out to [last-translation-benchmark@vilda.net](mailto:last-translation-benchmark@vilda.net) with inquiries.
Please do not reach out about the status of your pending submissions.
To speed up the review process, you can invite other speakers of your languages who can review your submissions or nominate yourself to be a reviewer.
