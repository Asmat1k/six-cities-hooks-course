import {Link} from 'react-router';
import type {OfferPreview} from '@/entities/offer';
import {FavoritesList} from './favorites-list';
import './favorites.css';

// Избранное `/favorites` (этап 8): данные всегда с сервера - их грузит и
// фильтрует по подтверждённому множеству маршрут (слой app). Пустое
// состояние - по вёрстке markup/favorites-empty.html: «Nothing yet saved»
// и кнопка на главную.

interface FavoritesPageProps {
  offers: OfferPreview[];
}

export function FavoritesPage({offers}: FavoritesPageProps) {
  if (offers.length === 0) {
    return (
      <>
        <title>Six Cities - Favorites (0)</title>

        <main className="page__main">
          <div className="container favorites favorites--empty">
            <h1 className="visually-hidden">Favorites (empty)</h1>
            <section className="empty favorites__empty" aria-labelledby="favorites-empty-title">
              <img className="empty__image" src="/img/nothing-saved.svg" width="160" height="160" alt="" />
              <h2 className="empty__title" id="favorites-empty-title">Nothing yet saved</h2>
              <p className="empty__text">
                Save properties to narrow down search or plan your future trips
              </p>
              <Link className="button favorites__find" to="/">Find a place</Link>
            </section>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <title>{`Six Cities - Favorites (${String(offers.length)})`}</title>

      <main className="page__main">
        <div className="container">
          <FavoritesList offers={offers} />
        </div>
      </main>
    </>
  );
}
