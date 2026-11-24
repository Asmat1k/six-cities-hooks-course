import {Link} from 'react-router';
import type {OfferPreview} from '@/entities/offer';
import {OfferCardList} from '@/entities/offer';
import {selectFavoriteCityGroups} from '../model/favorites-selectors';

// Избранное из вёрстки (markup/favorites.html): список сгруппирован по
// городам, карточка та же, что на главной, но в компактном варианте `row`.
// Группировка - мемоизированный селектор модели (этап 9); удаление
// происходит кнопкой на карточке (H9), страница только показывает данные.

interface FavoritesListProps {
  offers: OfferPreview[];
}

export function FavoritesList({offers}: FavoritesListProps) {
  const groups = selectFavoriteCityGroups(offers);

  return (
    <div className="favorites">
      <h1 className="favorites__title">Saved listing</h1>
      <ul className="favorites__list">
        {groups.map((group) => (
          <li className="favorites__group" key={group.city}>
            <section
              className="favorites__city"
              aria-labelledby={`fav-${group.city.toLowerCase()}`}
            >
              <h2
                className="favorites__city-title"
                id={`fav-${group.city.toLowerCase()}`}
              >
                <Link className="favorites__city-link" to="/">
                  <svg className="favorites__city-icon" aria-hidden="true">
                    <use href="#icon-pin" />
                  </svg>
                  {group.city}
                </Link>
              </h2>
              <div className="favorites__places">
                <OfferCardList offers={group.offers} variant="row" />
              </div>
            </section>
          </li>
        ))}
      </ul>
    </div>
  );
}
