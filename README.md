# In the Realm of Magic: A Realms Spell Planner
In the Realm of Magic (IRM) is a program that will aid users in the creation and understanding of spells and spell builds for the LARP game in New England called the Realms

## Project Structure
```text
.
|-- index.html
|-- builder.html
|-- data/
|   |-- spells.json
|   `-- spells.md
`-- assets/
    |-- css/
    |   `-- style.css
    |-- js/
    |   `-- builder.js
    |-- icons/
    `-- fonts/
```

## Spell Data Shape
Each spell record in `data/spells.json` uses this structure:

- `id`: stable slug identifier
- `name`: spell name
- `circle`: spell circle number
- `casting`: structured casting metadata
- `description`: rules text without the leading casting metadata block

The `casting` object currently supports:

- `uses`
- `verbal`
- `material`
- `active`
- `caveats`
